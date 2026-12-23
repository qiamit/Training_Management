import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Icon } from "@/components/icon";
import { InfoHint } from "@/components/info-hint";
import { BRAND, brandPhoneTel } from "@/lib/brand";
import {
  loadCertificateVerification,
  type CertificateVerification,
} from "@/lib/certificates/verification";

type CheckState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "genuine"; record: CertificateVerification };

/** Dates as printed on the certificate, whatever the visitor's time zone. */
function indianDate(value: string) {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function VerifyCertificatePage() {
  const { code } = useParams();

  // The page names a person, so search engines must not keep a copy.
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-surface-alt px-4 py-8 lg:min-h-0 lg:overflow-y-auto">
      <div className="w-full max-w-lg">
        <div className="mb-4 flex items-center justify-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Certificate Check
          </h1>
          <InfoHint label="About the certificate check">
            Every new {BRAND.tradingAs} certificate carries a QR code that opens
            this page. Make sure the address bar shows {BRAND.websiteLabel}: a
            forged certificate could point to a copy of this page elsewhere.
          </InfoHint>
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-card">
          {code ? (
            <CertificateCheck key={code} code={code} />
          ) : (
            <p className="text-center text-[15px] text-ink-2">
              Scan the QR code printed on the certificate to check it.
            </p>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-ink-2">
          Questions?{" "}
          <a
            href={`mailto:${BRAND.email}`}
            className="font-semibold text-accent hover:text-accent-hover"
          >
            {BRAND.email}
          </a>{" "}
          ·{" "}
          <a
            href={`tel:${brandPhoneTel(BRAND.phones[0])}`}
            className="font-semibold text-accent hover:text-accent-hover"
          >
            +91 {BRAND.phones[0]}
          </a>
        </p>
      </div>
    </div>
  );
}

function CertificateCheck({ code }: { code: string }) {
  const [state, setState] = useState<CheckState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadCertificateVerification(code)
      .then((record) => {
        if (cancelled) return;
        setState(record ? { status: "genuine", record } : { status: "missing" });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [code, attempt]);

  if (state.status === "loading") {
    return (
      <p role="status" className="text-center text-[15px] text-ink-2">
        Checking the certificate…
      </p>
    );
  }

  if (state.status === "error") {
    return (
      <div role="alert" className="text-center">
        <h2 className="text-lg font-semibold text-ink">Could Not Check</h2>
        <p className="mt-2 text-[15px] text-ink-2">
          The certificate could not be checked right now. Check your internet
          connection and try again.
        </p>
        <button
          type="button"
          onClick={() => {
            setState({ status: "loading" });
            setAttempt((n) => n + 1);
          }}
          className="mt-4 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (state.status === "missing") {
    return (
      <div role="alert" className="text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
          <Icon name="warning" className="h-6 w-6" />
        </span>
        <h2 className="mt-3 text-lg font-semibold text-ink">
          No Matching Certificate
        </h2>
        <p className="mt-2 text-[15px] text-ink-2">
          {BRAND.tradingAs} has no issued certificate for this code. Do not rely
          on the certificate until you have confirmed it with us.
        </p>
      </div>
    );
  }

  const { record } = state;
  const issued = indianDate(record.issued_at);
  const firstIssued = indianDate(record.first_issued_at);
  const rows: Array<[string, string]> = [
    ["Name", record.trainee_name],
    ["Organization", record.organization_name ?? ""],
    ["Training", record.programme_title],
    [
      "Training Date",
      record.training_date ? indianDate(record.training_date) : "",
    ],
    ["Training Code", record.training_code ?? ""],
    [
      "Assessment",
      record.passed == null ? "" : record.passed ? "Passed" : "Not Passed",
    ],
    ["First Issued On", firstIssued === issued ? "" : firstIssued],
    ["Issued On", issued],
  ];

  return (
    <div>
      <div role="status" className="text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <Icon name="shield" className="h-6 w-6" />
        </span>
        <h2 className="mt-3 text-lg font-semibold text-emerald-700">
          Genuine Certificate
        </h2>
        <p className="mt-1 text-[15px] text-ink-2">
          Issued by {BRAND.tradingAs}. The details below must match the
          certificate you were given.
        </p>
      </div>
      <dl className="mt-5 divide-y divide-line border-t border-line">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="flex justify-between gap-6 py-2.5">
              <dt className="shrink-0 text-sm text-ink-2">{label}</dt>
              <dd className="min-w-0 break-words text-right text-sm font-semibold text-ink">
                {value}
              </dd>
            </div>
          ))}
      </dl>
    </div>
  );
}
