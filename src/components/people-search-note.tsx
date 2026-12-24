import { InfoHint } from "@/components/info-hint";
import type { PeopleSearch } from "@/lib/people-search";

/** Under the results of a people search: progress, errors and the full search. */
export function PeopleSearchNote({ search }: { search: PeopleSearch }) {
  if (search.error) {
    return (
      <p role="alert" className="text-xs text-red-600">
        The search did not work: {search.error}
      </p>
    );
  }
  if (search.searching) {
    return (
      <p role="status" className="text-xs text-slate-500">
        Searching…
      </p>
    );
  }
  if (!search.people || search.complete) return null;
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={search.searchAll}
        className="text-xs font-semibold text-indigo-600 hover:underline"
      >
        Search All Records
      </button>
      <InfoHint label="About Search All Records">
        The list shows people whose name, email or mobile starts with your text,
        and employees of organizations with that name. Search All Records also
        finds a surname or a word in the middle. It takes longer.
      </InfoHint>
    </div>
  );
}
