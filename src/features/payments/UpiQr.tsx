import { useMemo } from "react";
import qrcode from "qrcode-generator";
import { upiPaymentUri, type UpiPayment } from "./upi";

/** Light margin, in modules, that scanners need around a QR code. */
const QUIET = 4;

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
  const { size, path } = useMemo(() => {
    // Level L keeps the squares as large as possible, which suits a screen.
    const qr = qrcode(0, "L");
    qr.addData(uri);
    qr.make();
    const count = qr.getModuleCount();
    let d = "";
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.isDark(row, col)) d += `M${col + QUIET} ${row + QUIET}h1v1h-1z`;
      }
    }
    return { size: count + QUIET * 2, path: d };
  }, [uri]);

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
