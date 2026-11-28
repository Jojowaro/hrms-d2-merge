// Penjaga teks untuk semua isian D1 (dipanggil dari proxy.ts untuk setiap POST/PUT/PATCH ke /api/d1).
// Menolak teks "aneh" seperti zalgo (huruf bertumpuk tanda diakritik), karakter tersembunyi/zero-width,
// pembalik arah teks (bidi), dan karakter kontrol. Huruf beraksen biasa (é, ñ, ü) tetap diterima.

// Karakter kontrol (kecuali tab dan baris baru) dan blok C1.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u;
// Format/tak terlihat: zero-width, soft hyphen, BOM, pembalik arah teks (bidi), dll. (kategori Unicode Cf)
const INVISIBLE = /[\p{Cf}ᅟᅠㅤﾠ⠀]/u;
// Tanda diakritik bertumpuk (ciri zalgo) atau tanda diakritik yang tidak menempel pada huruf.
const STACKED_MARKS = /\p{M}{2,}/u;
const ORPHAN_MARK = /(^|[\s\p{P}\p{S}\p{N}])\p{M}/u;

const FIELD_LABEL: Record<string, string> = {
  nama_departemen: "Nama departemen",
  nama_posisi: "Nama posisi",
  name: "Nama",
  title: "Nama",
  deskripsi_posisi: "Deskripsi posisi",
  deskripsi: "Deskripsi",
  description: "Deskripsi",
  job_code: "Kode posisi",
  kpi_name: "Nama KPI",
  nama_kpi: "Nama KPI",
  kpi_target: "Target KPI",
  certification_name: "Nama sertifikasi",
  issuing_authority: "Lembaga penerbit",
  regulation_reference: "Dasar regulasi",
  notes: "Catatan",
  requirement: "Isi requirement",
  requested_by: "Peminta",
  recipients: "Email penerima",
  category: "Kategori",
};

export function textProblem(value: string): string | null {
  const text = value.normalize("NFC");
  if (CONTROL.test(text)) return "karakter kontrol";
  if (INVISIBLE.test(text)) return "karakter tersembunyi";
  if (STACKED_MARKS.test(text) || ORPHAN_MARK.test(text)) return "huruf bertumpuk (zalgo)";
  return null;
}

function labelFor(path: (string | number)[]) {
  const key = [...path].reverse().find((part) => typeof part === "string") as string | undefined;
  const index = path.find((part) => typeof part === "number") as number | undefined;
  const base = (key && FIELD_LABEL[key]) || key || "Isian";
  return index !== undefined ? `${base} (baris ${index + 1})` : base;
}

/** Cari string bermasalah di seluruh isi JSON (termasuk array/objek bertingkat). */
export function findBadText(value: unknown, path: (string | number)[] = []): string | null {
  if (typeof value === "string") {
    const problem = textProblem(value);
    return problem
      ? `${labelFor(path)} berisi ${problem}. Gunakan huruf, angka, spasi, dan tanda baca biasa.`
      : null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const found = findBadText(value[i], [...path, i]);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      const found = findBadText(child, [...path, key]);
      if (found) return found;
    }
  }
  return null;
}
