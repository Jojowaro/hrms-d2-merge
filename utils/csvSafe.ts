// Sel CSV yang aman dibuka di Excel/Google Sheets.
// Teks yang diawali = + - @ (atau tab/CR) bisa dijalankan sebagai rumus (CSV/formula injection),
// mis. nama posisi "=HYPERLINK(...)". Teks seperti itu diberi awalan ' supaya tampil sebagai teks biasa.
// Angka biasa (mis. "-5" atau "+2.5") tidak diubah.
export function csvCell(value: string | number | undefined | null) {
  if (value === null || value === undefined) return '""';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^[-+]?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
