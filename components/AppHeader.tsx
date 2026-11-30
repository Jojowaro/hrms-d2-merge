"use client";

import type { ReactNode } from "react";
import AppNavbar from "@/components/AppNavbar";

// Header semua halaman D3: navbar bersama (toggle EN/ID dan lonceng notifikasi gabungan ada di AppNavbar).
export default function AppHeader({ pageTitle }: { pageTitle: ReactNode }) {
  return <AppNavbar breadcrumbs={["HRMS", pageTitle]} />;
}
