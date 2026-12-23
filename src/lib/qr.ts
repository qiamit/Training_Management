import qrcode from "qrcode-generator";

/** Light margin, in modules, that scanners need around a QR code. */
const QUIET = 4;

/**
 * QR code as one SVG path, drawn in the browser so that no outside service
 * sees what it holds. `size` is the side of the viewBox, margin included.
 */
export function qrPath(
  text: string,
  errorCorrection: "L" | "M",
): { size: number; path: string } {
  const qr = qrcode(0, errorCorrection);
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) path += `M${col + QUIET} ${row + QUIET}h1v1h-1z`;
    }
  }
  return { size: count + QUIET * 2, path };
}
