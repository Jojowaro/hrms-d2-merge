"use client";

import { useEffect, useState } from "react";

// Nama departemen aktif dari tabel d1_departments (halaman Departemen), untuk pilihan filter.
// extraNames: nama departemen yang muncul di data tapi tidak ada di daftar (tetap bisa difilter).
export function useD1Departments(extraNames: string[] = []) {
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/d1/departments")
      .then((response) => response.json())
      .then((json) => {
        if (!active || !json.success) return;
        setNames((json.data as { nama_departemen?: string }[]).map((d) => String(d.nama_departemen || "").trim()).filter(Boolean));
      })
      .catch(() => {
        // Gagal memuat: pilihan filter tetap memakai nama dari data.
      });
    return () => {
      active = false;
    };
  }, []);

  const seen = new Set<string>();
  return [...names, ...extraNames]
    .map((name) => name.trim())
    .filter((name) => {
      const key = name.toLocaleLowerCase("id-ID");
      if (!name || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.localeCompare(b, "id-ID"));
}
