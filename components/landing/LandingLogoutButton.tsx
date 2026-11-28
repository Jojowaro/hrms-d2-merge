"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/utils/supabase/client";

// Tombol logout di landing page (kembali ke halaman login).
export default function LandingLogoutButton({ language = "en" }: { language?: "en" | "id" }) {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await createClient().auth.signOut({ scope: "local" }).catch(() => undefined);
      router.replace("/login");
      router.refresh();
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleSignOut()}
      disabled={isSigningOut}
      className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border-2 border-[#d9364f] px-4 py-1.5 text-xs font-bold text-[#f87185] transition-colors hover:bg-[#d9364f] hover:text-white disabled:opacity-60 sm:text-sm"
    >
      <LogOut className="h-4 w-4" /> {isSigningOut ? (language === "id" ? "Keluar..." : "Signing out...") : "Logout"}
    </button>
  );
}
