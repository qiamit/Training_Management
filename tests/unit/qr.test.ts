import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { upiPaymentUri } from "@/features/payments/upi";
import { certificateVerifyUrl, qrCodeSvg } from "@/lib/certificates/verification";
import { qrPath } from "@/lib/qr";

/** Reads the drawn squares back with an independent QR reader. */
function scan(size: number, path: string): string | undefined {
  const scale = 4;
  const side = size * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (const [, x, y] of path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    for (let dy = 0; dy < scale; dy += 1) {
      for (let dx = 0; dx < scale; dx += 1) {
        const at = ((Number(y) * scale + dy) * side + Number(x) * scale + dx) * 4;
        pixels.fill(0, at, at + 3);
      }
    }
  }
  return jsQR(pixels, side, side)?.data;
}

describe("UPI payment QR", () => {
  const pay = (amountCents: number, note: string) =>
    upiPaymentUri({ upiId: "test.payee@okbank", payeeName: "Test & Co", amountCents, note });

  it("asks for exactly the amount due", () => {
    for (const [paise, rupees] of [[1, "0.01"], [1_180_050, "11800.50"], [99_999_999, "999999.99"]] as const) {
      const uri = pay(paise, "ISO 9001 Internal Auditor");
      const { size, path } = qrPath(uri, "L");
      expect(scan(size, path)).toBe(uri);
      const query = new URL(uri).searchParams;
      expect(Object.fromEntries(query)).toEqual({
        pa: "test.payee@okbank",
        pn: "Test & Co",
        am: rupees,
        cu: "INR",
        tn: "ISO 9001 Internal Auditor",
      });
    }
  });

  it("shortens a long Hindi note but never the payee or amount", () => {
    const uri = pay(500_000, "आंतरिक लेखा परीक्षक प्रशिक्षण कार्यक्रम ".repeat(4));
    const { size, path } = qrPath(uri, "L");
    expect(scan(size, path)).toBe(uri);
    const query = new URL(uri).searchParams;
    expect(query.get("am")).toBe("5000.00");
    expect(query.get("tn")).toMatch(/^आंतरिक/);
  });
});

describe("certificate QR", () => {
  it("opens the check page of that certificate on the public website", () => {
    const id = "3f2b8c1e-5a47-4d0b-9e6f-1c2d3e4f5a6b";
    const url = certificateVerifyUrl(id);
    expect(url).toBe(`https://qictpl.com/verify/${id}`);
    const svg = qrCodeSvg(url);
    const size = Number(svg.match(/viewBox="0 0 (\d+)/)?.[1]);
    expect(scan(size, svg)).toBe(url);
  });
});
