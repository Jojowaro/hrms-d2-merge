"use client";

import type { ReactNode } from "react";
import AppNavbar from "@/components/AppNavbar";
import LanguageToggle from "@/components/i18n/LanguageToggle";
import TicketNotificationBell from "@/components/TicketNotificationBell";

// Header semua halaman D3, kini memakai navbar bersama bergaya CRM week9.
// Fitur D3 tetap: toggle EN/ID dan lonceng notifikasi tiket.
// Halaman tiket mengirim lonceng sendiri yang diisi dari tiket yang sudah dimuat.
export default function AppHeader({ pageTitle, notificationSlot }: { pageTitle: ReactNode; notificationSlot?: ReactNode }) {
  return (
    <AppNavbar
      breadcrumbs={["HRMS", pageTitle]}
      actions={[
        <LanguageToggle key="lang" />,
        <div key="bell" className="relative flex items-center">{notificationSlot ?? <TicketNotificationBell />}</div>,
      ]}
    />
  );
}
