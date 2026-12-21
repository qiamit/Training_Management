import { useMemo, useRef } from "react";
import type { Invoice } from "@/lib/firebase/types";
import {
  invoiceTitle,
  renderInvoiceHtml,
  type InvoiceRenderFallback,
} from "@/lib/invoices/invoice-html";

/**
 * Printable A4 invoice. The invoice is a standalone HTML document shown in an
 * iframe, and printing prints that iframe only — its print stylesheet cannot
 * affect the dashboard. "Print / Save as PDF" uses the browser's print dialog.
 */
export function InvoiceViewer({
  invoice,
  fallback,
  onClose,
}: {
  invoice: Invoice;
  fallback?: InvoiceRenderFallback;
  onClose: () => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => renderInvoiceHtml(invoice, fallback), [invoice, fallback]);

  function print() {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-viewer-title"
    >
      <div className="flex h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div>
            <h2
              id="invoice-viewer-title"
              className="text-base font-semibold text-ink"
            >
              {invoiceTitle(invoice)} {invoice.invoice_number}
            </h2>
            {invoice.status === "void" ? (
              <p className="text-xs font-semibold text-rose-600">
                This invoice is void.
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={print}
              className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
            >
              Print / Save as PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line text-2xl leading-none text-ink-2 hover:bg-slate-50"
              title="Close"
              aria-label="Close"
            >
              ×
            </button>
          </div>
        </div>
        <iframe
          ref={frameRef}
          title={`${invoiceTitle(invoice)} ${invoice.invoice_number}`}
          srcDoc={html}
          sandbox="allow-same-origin allow-modals"
          className="min-h-0 flex-1 border-0 bg-slate-100"
        />
      </div>
    </div>
  );
}
