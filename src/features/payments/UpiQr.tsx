import { useMemo } from "react";
import { qrPath } from "@/lib/qr";
import { upiPaymentUri, type UpiPayment } from "./upi";

/**
 * UPI payment QR drawn in the browser, so the UPI ID and amount are never sent
 * to an outside service and the code does not depend on one being up.
 */
export function UpiQr({
  upiId,
  payeeName,
  amountCents,
  note,
  className = "",
}: UpiPayment & { className?: string }) {
  const uri = upiPaymentUri({ upiId, payeeName, amountCents, note });
  // Level L keeps the squares as large as possible, which suits a screen.
  const { size, path } = useMemo(() => qrPath(uri, "L"), [uri]);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="UPI payment QR code"
      className={`h-60 w-60 max-w-full rounded-lg border border-line bg-white ${className}`}
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
