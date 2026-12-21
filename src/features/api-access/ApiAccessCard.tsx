import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/dashboard-shell";
import { InfoHint } from "@/components/info-hint";
import { useAuth } from "@/features/auth/AuthProvider";
import { functionsClient } from "@/lib/firebase/client";
import { firebaseFunctionsBaseUrl } from "@/lib/firebase/config";

type ApiScope = "read" | "write";

type ApiKeyRecord = {
  id: string;
  name: string;
  key_prefix: string;
  scopes: ApiScope[];
  created_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
};

type ListResponse = { keys?: ApiKeyRecord[] };
type CreateResponse = { key?: string; record?: ApiKeyRecord };
type RevokeResponse = { record?: ApiKeyRecord };

const MCP_URL = `${firebaseFunctionsBaseUrl}/mcp`;
const REST_URL = `${firebaseFunctionsBaseUrl}/api`;

const MCP_CONFIG_SNIPPET = `{
  "mcpServers": {
    "qictpl-training": {
      "type": "http",
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer YOUR_API_KEY" }
    }
  }
}`;

const REST_SNIPPET = `curl ${REST_URL}/tools \\
  -H "Authorization: Bearer YOUR_API_KEY"

curl -X POST ${REST_URL}/tools/list_training_requests \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"status":"pending","limit":10}'`;

function formatDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-IN");
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Company Settings card: API keys that let an AI agent operate the platform. */
export function ApiAccessCard() {
  const { profile } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";

  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [allowWrite, setAllowWrite] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<ApiKeyRecord | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await functionsClient.invoke<ListResponse>("apiKeys", {
      body: { action: "list" },
    });
    if (err) {
      setError(
        `API keys could not be loaded: ${err.message} This does not affect the AI provider key above.`,
      );
      setKeys([]);
    } else {
      setError(null);
      setKeys(data?.keys ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isSuperAdmin) void load();
  }, [isSuperAdmin, load]);

  if (!isSuperAdmin) return null;

  async function createKey() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a name for the key, e.g. the agent that will use it.");
      return;
    }
    setCreating(true);
    setError(null);
    setMessage(null);
    const scopes: ApiScope[] = allowWrite ? ["read", "write"] : ["read"];
    const { data, error: err } = await functionsClient.invoke<CreateResponse>("apiKeys", {
      body: { action: "create", name: trimmed, scopes },
    });
    setCreating(false);
    if (err || !data?.key) {
      setError(err?.message ?? "Could not create the API key.");
      return;
    }
    setNewKey(data.key);
    setName("");
    setAllowWrite(false);
    await load();
  }

  async function revokeKey(record: ApiKeyRecord) {
    setRevokingId(record.id);
    setError(null);
    setMessage(null);
    const { error: err } = await functionsClient.invoke<RevokeResponse>("apiKeys", {
      body: { action: "revoke", id: record.id },
    });
    setRevokingId(null);
    setConfirmRevoke(null);
    if (err) {
      setError(err.message);
      return;
    }
    setMessage(`API key "${record.name}" revoked. Agents using it are now locked out.`);
    await load();
  }

  async function copy(label: string, text: string) {
    const ok = await copyText(text);
    setCopied(ok ? label : null);
    if (!ok) setError("Could not copy automatically. Select the text and copy it manually.");
    if (ok) window.setTimeout(() => setCopied((c) => (c === label ? null : c)), 2000);
  }

  const copyButtonClass =
    "rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50";

  return (
    <Panel className="grid gap-4">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold text-slate-900">API &amp; Agent Access</h2>
        <InfoHint label="About API and agent access">
          Create an API key to let an AI agent (for example a Claude agent) work in this
          platform over MCP or the REST API. A key acts with your super admin access, so
          share it only with agents you trust and revoke it when it is no longer needed.
        </InfoHint>
      </div>

      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {message}
        </p>
      ) : null}

      {newKey ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
          <p className="text-sm font-semibold text-amber-900">
            Copy your new API key now — it will not be shown again.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-slate-900">
              {newKey}
            </code>
            <button type="button" onClick={() => void copy("key", newKey)} className={copyButtonClass}>
              {copied === "key" ? "Copied" : "Copy"}
            </button>
            <button type="button" onClick={() => setNewKey(null)} className={copyButtonClass}>
              I have saved it
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-slate-700">Key name</span>
          <input
            type="text"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Claude operations agent"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500"
          />
        </label>
        <div className="flex flex-wrap items-center gap-4 text-sm text-slate-700 sm:pb-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked disabled readOnly />
            Read
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={allowWrite}
              onChange={(e) => setAllowWrite(e.target.checked)}
            />
            Write (approve requests, assign trainers, notify, mark paid)
          </label>
        </div>
        <button
          type="button"
          disabled={creating}
          onClick={() => void createKey()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {creating ? "Creating…" : "Create API key"}
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="border border-slate-200 px-3 py-2.5 text-left">Name</th>
                <th className="border border-slate-200 px-3 py-2.5 text-left">Key</th>
                <th className="border border-slate-200 px-3 py-2.5 text-left">Scopes</th>
                <th className="border border-slate-200 px-3 py-2.5 text-left">Created</th>
                <th className="border border-slate-200 px-3 py-2.5 text-left">Last used</th>
                <th className="border border-slate-200 px-3 py-2.5 text-left">Status</th>
                <th className="border border-slate-200 px-3 py-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="border border-slate-200 px-3 py-4 text-center text-slate-500">
                    Loading API keys…
                  </td>
                </tr>
              ) : keys.length === 0 ? (
                <tr>
                  <td colSpan={7} className="border border-slate-200 px-3 py-4 text-center text-slate-500">
                    No API keys yet.
                  </td>
                </tr>
              ) : (
                keys.map((k) => (
                  <tr key={k.id} className={k.revoked_at ? "bg-slate-50 text-slate-400" : "text-slate-800"}>
                    <td className="border border-slate-200 px-3 py-2.5 font-medium">{k.name}</td>
                    <td className="border border-slate-200 px-3 py-2.5 font-mono text-xs">
                      {k.key_prefix}…
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5">{k.scopes.join(", ")}</td>
                    <td className="border border-slate-200 px-3 py-2.5">{formatDate(k.created_at)}</td>
                    <td className="border border-slate-200 px-3 py-2.5">
                      {k.last_used_at ? formatDate(k.last_used_at) : "Never"}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5">
                      {k.revoked_at ? (
                        <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                          Revoked {formatDate(k.revoked_at)}
                        </span>
                      ) : (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-center">
                      {k.revoked_at ? (
                        "—"
                      ) : confirmRevoke?.id === k.id ? (
                        <span className="inline-flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            disabled={revokingId === k.id}
                            onClick={() => void revokeKey(k)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                          >
                            {revokingId === k.id ? "Revoking…" : "Confirm revoke"}
                          </button>
                          <button
                            type="button"
                            disabled={revokingId === k.id}
                            onClick={() => setConfirmRevoke(null)}
                            className={copyButtonClass}
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRevoke(k)}
                          className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 p-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Connect an agent</h3>
          <InfoHint label="How to connect an agent">
            Send the key as <code className="font-mono">Authorization: Bearer YOUR_API_KEY</code>.
            Read keys can look things up; write keys can also change requests, send
            notifications and mark payments paid. Every change is recorded in the audit log.
          </InfoHint>
        </div>
        <div className="grid gap-2 text-sm sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:items-center">
          <span className="font-medium text-slate-700">MCP server URL</span>
          <code className="break-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900">
            {MCP_URL}
          </code>
          <button type="button" onClick={() => void copy("mcp", MCP_URL)} className={copyButtonClass}>
            {copied === "mcp" ? "Copied" : "Copy"}
          </button>
          <span className="font-medium text-slate-700">REST base URL</span>
          <code className="break-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900">
            {REST_URL}
          </code>
          <button type="button" onClick={() => void copy("rest", REST_URL)} className={copyButtonClass}>
            {copied === "rest" ? "Copied" : "Copy"}
          </button>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              MCP client config (Streamable HTTP)
            </p>
            <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100">
              {MCP_CONFIG_SNIPPET}
            </pre>
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              REST example
            </p>
            <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100">
              {REST_SNIPPET}
            </pre>
          </div>
        </div>
      </div>
    </Panel>
  );
}
