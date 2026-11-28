"use client";

import { createClient } from "@/utils/supabase/client";

// Web gabungan: klien browser D4 memakai klien bersama yang diarahkan ke API Neon (/api/neon).
// Akses baris tetap dibatasi: aturan D4 ditiru di lib/neon/d4-rules.ts dan di API D4.
export function hasSupabaseConfig(): boolean {
  return true;
}

export function createD4BrowserClient() {
  return createClient();
}
