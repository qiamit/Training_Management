import { firebaseClient } from "@/lib/firebase/client";
import { fetchPage } from "@/lib/firebase/paging";
import type { AppRole, Organization, Profile } from "@/lib/firebase/types";
import { useCallback, useEffect, useRef, useState } from "react";

/** Most people one quick lookup brings back. */
const QUICK_LIMIT = 50;
/** An organization can have many employees, and staff pick all of them at once. */
const ORG_LIMIT = 500;
const MAX_ORGS = 10;
const KEEP_ALL_MS = 5 * 60_000;

type OrgName = Pick<Organization, "id" | "name">;

/** The spellings a name may be stored in: the server compares capitals. */
export function nameSpellings(term: string): string[] {
  const lower = term.toLowerCase();
  const title = lower.replace(/(^|[\s.'-])(\p{L})/gu, (_, before, letter) =>
    `${before}${letter.toUpperCase()}`,
  );
  return [...new Set([term, title, lower, term.toUpperCase()])];
}

function matches(person: Profile, term: string, orgNames: Map<string, string>) {
  return [
    person.full_name,
    person.email,
    person.mobile,
    person.org_id ? orgNames.get(person.org_id) : null,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(term.toLowerCase());
}

/**
 * People whose name, email or mobile starts with the text, and everybody in an
 * organization whose name contains it. Reads only those.
 */
export async function findPeople(
  term: string,
  roles: AppRole[],
  orgs: OrgName[] = [],
): Promise<Profile[]> {
  const startsWith = (column: string, prefix: string) =>
    fetchPage<Profile>(
      { table: "profiles", orderBy: column, ascending: true, prefix },
      QUICK_LIMIT,
    ).then((page) => page.rows);
  const inOrg = async (org: OrgName) => {
    const { data, error } = await firebaseClient
      .from("profiles")
      .select("*")
      .eq("org_id", org.id)
      .limit(ORG_LIMIT);
    if (error) throw new Error(error.message);
    return (data ?? []) as Profile[];
  };
  const digits = term.replace(/[\s-]/g, "");
  const found = await Promise.all([
    ...nameSpellings(term).map((name) => startsWith("full_name", name)),
    ...[...new Set([term, term.toLowerCase()])].map((email) =>
      startsWith("email", email),
    ),
    ...(/^\+?\d{3,}$/.test(digits)
      ? [...new Set([digits, `+91${digits}`, `+91 ${digits}`])].map((mobile) =>
          startsWith("mobile", mobile),
        )
      : []),
    ...orgs
      .filter((o) => o.name.toLowerCase().includes(term.toLowerCase()))
      .slice(0, MAX_ORGS)
      .map(inOrg),
  ]);
  const byId = new Map(found.flat().map((p) => [p.id, p]));
  return [...byId.values()].filter((p) => roles.includes(p.role));
}

let everybody: { at: number; key: string; people: Promise<Profile[]> } | null = null;

/** Everybody with these roles. Large: only when the person asks for it. */
function allPeople(roles: AppRole[]): Promise<Profile[]> {
  const key = roles.join();
  if (everybody?.key !== key || Date.now() - everybody.at > KEEP_ALL_MS) {
    const people = Promise.resolve(
      firebaseClient.from("profiles").select("*").in("role", roles),
    ).then(({ data, error }) => {
      if (error) {
        everybody = null;
        throw new Error(error.message);
      }
      return (data ?? []) as Profile[];
    });
    everybody = { at: Date.now(), key, people };
  }
  return everybody.people;
}

export type PeopleSearch = {
  /** Null while nothing is searched for. */
  people: Profile[] | null;
  searching: boolean;
  /** Looked at everybody, not only at how names start. */
  complete: boolean;
  error: string | null;
  searchAll: () => void;
  /** Looks again, after one of the people was changed. */
  reload: () => Promise<void>;
};

/**
 * Looks people up while the person types. The quick lookup misses a surname or
 * another word in the middle, so when it finds nobody everybody is searched,
 * and `searchAll` does the same on request.
 */
export function usePeopleSearch(
  text: string,
  options: {
    roles: AppRole[];
    orgs?: OrgName[];
    keep?: (person: Profile) => boolean;
    /** Do not search everybody unasked: the text is often not a name. */
    quickOnly?: boolean;
  },
): PeopleSearch {
  const term = text.trim();
  const latest = useRef(options);
  latest.current = options;
  const ticket = useRef(0);
  const [state, setState] = useState<Omit<PeopleSearch, "searchAll" | "reload">>({
    people: null,
    searching: false,
    complete: false,
    error: null,
  });

  const run = useCallback(async (value: string, everyone: boolean) => {
    const mine = ++ticket.current;
    const { roles, orgs = [], keep = () => true, quickOnly } = latest.current;
    setState((prev) => ({ ...prev, searching: true, error: null }));
    const show = (people: Profile[], complete: boolean) => {
      if (mine !== ticket.current) return;
      setState({
        people: people
          .filter(keep)
          .sort((a, b) =>
            (a.full_name || a.email || "").localeCompare(b.full_name || b.email || ""),
          ),
        searching: false,
        complete,
        error: null,
      });
    };
    try {
      if (!everyone) {
        const quick = (await findPeople(value, roles, orgs)).filter(keep);
        if (quick.length || quickOnly) return show(quick, false);
        if (mine !== ticket.current) return;
      }
      const orgNames = new Map(orgs.map((o) => [o.id, o.name]));
      const all = await allPeople(roles);
      show(all.filter((p) => matches(p, value, orgNames)), true);
    } catch (err) {
      if (mine !== ticket.current) return;
      setState((prev) => ({
        ...prev,
        searching: false,
        error: err instanceof Error ? err.message : "Please try again.",
      }));
    }
  }, []);

  useEffect(() => {
    ticket.current += 1;
    if (term.length < 2) {
      setState({ people: null, searching: false, complete: false, error: null });
      return;
    }
    setState((prev) => ({ ...prev, searching: true }));
    const timer = setTimeout(() => void run(term, false), 350);
    return () => clearTimeout(timer);
  }, [term, run]);

  return {
    ...state,
    searchAll: () => void run(term, true),
    reload: async () => {
      everybody = null;
      if (state.people) await run(term, state.complete);
    },
  };
}
