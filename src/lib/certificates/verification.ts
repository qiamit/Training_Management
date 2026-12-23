import { FirebaseError } from "firebase/app";
import { doc, getDoc, setDoc } from "firebase/firestore";
import qrcode from "qrcode-generator";
import { BRAND } from "@/lib/brand";
import { firestore } from "@/lib/firebase/client";

/**
 * What the public check page shows for one certificate: only details already
 * printed on it (no marks, email, phone or user id). The document id is the
 * certificate's random UUID, so records cannot be guessed, and the rules allow
 * reading one by id only — never listing — and only while the certificate
 * itself is released.
 */
export type CertificateVerification = {
  id: string;
  trainee_name: string;
  organization_name: string | null;
  programme_title: string;
  training_code: string | null;
  training_date: string | null;
  passed: boolean | null;
  first_issued_at: string;
  issued_at: string;
};

const COLLECTION = "certificate_verifications";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Printed certificates outlive any one build, so the QR always points at the
 * public website, even when the certificate is generated from localhost.
 */
export function certificateVerifyUrl(certificateId: string) {
  return `${BRAND.website}/verify/${certificateId}`;
}

/** QR code as an inline SVG, so the certificate needs no outside service. */
export function qrCodeSvg(text: string) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  const size = count + quiet * 2;
  let path = "";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
    }
  }
  return `<svg viewBox="0 0 ${size} ${size}" width="112" height="112" shape-rendering="crispEdges" role="img" aria-label="QR code to verify this certificate"><rect width="${size}" height="${size}" fill="#ffffff"/><path d="${path}" fill="#0f172a"/></svg>`;
}

export async function saveCertificateVerification(
  record: CertificateVerification,
) {
  await setDoc(doc(firestore, COLLECTION, record.id), record);
}

/**
 * Null when the code matches no released certificate. The rules deny a read
 * for an unknown or on-hold certificate, so both look the same to a visitor.
 * Anything else (e.g. no internet) throws, so it is never shown as "not found".
 */
export async function loadCertificateVerification(
  certificateId: string,
): Promise<CertificateVerification | null> {
  if (!UUID.test(certificateId)) return null;
  try {
    const snap = await getDoc(
      doc(firestore, COLLECTION, certificateId.toLowerCase()),
    );
    return snap.exists() ? (snap.data() as CertificateVerification) : null;
  } catch (e) {
    if (e instanceof FirebaseError && e.code === "permission-denied") {
      return null;
    }
    throw e;
  }
}
