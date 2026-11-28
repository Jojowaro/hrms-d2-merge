// Status sertifikat karyawan terhadap persyaratan posisi (Kickoff: valid, expiring, expired).
// Juga menandai exception "petugas tidak bersertifikat" (Kickoff K-15: petugas Dangerous Goods).

export type CertStatus = "Valid" | "Akan Habis" | "Kedaluwarsa" | "Belum Punya";

/** Sertifikat dianggap "akan habis" bila masa berlakunya tinggal 60 hari atau kurang. */
export const CERT_EXPIRING_DAYS = 60;

export const CERT_STATUS_STYLE: Record<CertStatus, string> = {
  Valid: "border-[#bbf0d2] bg-[#eaf7f0] text-[#16834b]",
  "Akan Habis": "border-[#fde68a] bg-[#fffbeb] text-[#a16207]",
  Kedaluwarsa: "border-[#fecaca] bg-[#fff1f2] text-[#d64545]",
  "Belum Punya": "border-[#fecaca] bg-[#fff1f2] text-[#d64545]",
};

export function getCertStatus(expiryDate: string | null | undefined, today = new Date()): Exclude<CertStatus, "Belum Punya"> {
  if (!expiryDate) return "Valid";
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime())) return "Valid";
  const days = Math.floor((expiry.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return "Kedaluwarsa";
  if (days <= CERT_EXPIRING_DAYS) return "Akan Habis";
  return "Valid";
}

const normalize = (value: string | null | undefined) =>
  (value || "").toLocaleLowerCase("id-ID").replace(/[^a-z0-9]+/g, " ").trim();

/** Cocokkan nama sertifikat karyawan dengan nama persyaratan (salah satu memuat yang lain). */
export function certMatches(requirementName: string, employeeCertTitle: string | null | undefined) {
  const a = normalize(requirementName);
  const b = normalize(employeeCertTitle);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}
