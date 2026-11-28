// Pesan error untuk pengguna: detail teknis (pesan asli database) hanya dicatat di log server,
// tidak dikirim ke browser. Bug report BUG-UI-D1-002: "tidak menampilkan pesan error mentah database".

function rawMessage(err: unknown) {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err && 'message' in err) return String((err as { message: unknown }).message);
  return String(err ?? '');
}

export function friendlyErrorMessage(err: unknown): string {
  const raw = rawMessage(err);
  console.error('[D1 API]', raw, err);
  if (/fetch failed|network|ECONN|ETIMEDOUT|ENOTFOUND|timeout/i.test(raw)) {
    return 'Server database tidak dapat dihubungi. Periksa koneksi lalu coba lagi.';
  }
  return 'Terjadi kesalahan pada server. Silakan coba lagi atau hubungi admin.';
}
