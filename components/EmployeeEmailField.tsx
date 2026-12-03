"use client";

import { useState } from "react";
import { EMPLOYEE_EMAIL_DOMAIN, EMPLOYEE_EMAIL_LOCAL_PART_MAX_BYTES, allowsLimitedInput, employeeEmailLocalPart } from "@/utils/employee-profile-validation";

interface EmployeeEmailFieldProps {
  id: string;
  value: string;
  existingEmail?: string | null;
  language: "id" | "en";
  invalid?: boolean;
  readOnly?: boolean;
  onChange: (value: string) => void;
}

export default function EmployeeEmailField({ id, value, existingEmail, language, invalid = false, readOnly = false, onChange }: EmployeeEmailFieldProps) {
  const [limitReached, setLimitReached] = useState(false);
  const isLegacy = Boolean(existingEmail && employeeEmailLocalPart(existingEmail) === existingEmail);
  const localPart = employeeEmailLocalPart(value);
  const invalidDomain = !isLegacy && localPart.includes("@");
  const isUnchanged = Boolean(existingEmail && value.trim().toLowerCase() === existingEmail.trim().toLowerCase());
  const tooLong = !isLegacy && !isUnchanged && new TextEncoder().encode(localPart.trim()).length > EMPLOYEE_EMAIL_LOCAL_PART_MAX_BYTES;
  const hasError = invalid || invalidDomain || tooLong;
  const hint = readOnly
    ? language === "id" ? "Email dikelola melalui B2 dan tidak dapat diubah di sini." : "Email is managed through B2 and cannot be changed here."
    : isLegacy
    ? language === "id" ? "Email ini dikelola melalui B2 dan tetap digunakan apa adanya." : "This email is managed through B2 and remains unchanged."
    : language === "id" ? "Masukkan bagian sebelum @andima.co.id, maksimal 64 karakter." : "Enter the part before @andima.co.id, up to 64 characters.";
  const error = tooLong && !invalidDomain
    ? language === "id" ? "Bagian email sebelum @ maksimal 64 karakter." : "The part of the email before @ must be 64 characters or fewer."
    : language === "id" ? "Masukkan bagian depan atau alamat lengkap dengan domain @andima.co.id." : "Enter the local part or a full address ending in @andima.co.id.";

  return (
    <label className="block" htmlFor={id}>
      <span className="mb-1.5 block text-xs font-semibold text-slate-700">Email <span className="text-red-600">*</span></span>
      {readOnly || isLegacy ? (
        <input id={id} type="text" value={readOnly ? value : existingEmail ?? ""} readOnly aria-describedby={`${id}-hint`} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700" />
      ) : (
        <span className={`flex min-w-0 items-stretch overflow-hidden rounded-xl border bg-white focus-within:border-[#3B6FF5] focus-within:ring-2 focus-within:ring-[#3B6FF5]/20 ${hasError ? "border-red-500" : "border-slate-200"}`}>
          <input id={id} type="text" inputMode="email" autoComplete="off" spellCheck={false} value={localPart} onChange={(event) => { const next = employeeEmailLocalPart(event.target.value); if (!allowsLimitedInput(localPart.split("@")[0], next.split("@")[0], EMPLOYEE_EMAIL_LOCAL_PART_MAX_BYTES, "bytes")) { setLimitReached(true); return; } setLimitReached(false); onChange(next); }} aria-invalid={hasError || undefined} aria-describedby={`${id}-hint${hasError ? ` ${id}-error` : ""}`} required className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-slate-800 outline-none" />
          <span aria-hidden="true" className="shrink-0 border-l border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-600">{EMPLOYEE_EMAIL_DOMAIN}</span>
        </span>
      )}
      <span id={`${id}-hint`} className="mt-1 block text-xs text-slate-500">{hint}</span>
      {hasError && !isLegacy && !readOnly && <span id={`${id}-error`} className="mt-1 block text-xs text-red-600" role="alert">{error}</span>}
      {limitReached && !isLegacy && !readOnly && <span className="mt-1 block text-xs text-amber-700" role="status">{language === "id" ? "Maksimal 64 karakter sebelum @. Input yang melebihi batas tidak ditambahkan." : "Maximum 64 characters before @. Input over the limit was not added."}</span>}
    </label>
  );
}
