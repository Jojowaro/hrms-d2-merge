"use client";

import Select from "@/components/ui/Select";
import { EARLIEST_DATE, isIsoDateWithin, JOIN_DATE_MAX_DAYS_AHEAD, shiftLocalIsoDate } from "@/lib/input-limits";
import Link from "next/link";
import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  employmentStatuses,
  type DepartmentOption,
  type EmploymentStatus,
  type PositionOption,
} from "@/types/employee";
import { createEmployeeProfile } from "@/app/employees/actions";
import { hrmsStatusLabel } from "@/components/hrms/HrmsStatusPill";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { buttonClass, inputClass, labelClass, modalClass } from "@/components/ui/styles";
import EmployeeEmailField from "@/components/EmployeeEmailField";
import { EMPLOYEE_ID_MAX_LENGTH, EMPLOYEE_IDENTITY_MAX_LENGTH, EMPLOYEE_LOCATION_MAX_LENGTH, EMPLOYEE_WORK_LOCATIONS, EMPLOYEE_NAME_MAX_LENGTH, EMPLOYEE_PHONE_MAX_DIGITS, EMPLOYEE_PHONE_MAX_LENGTH, allowsLimitedInput, allowsLimitedPhoneInput, employeeEmailForSave, exceedsEmployeeFieldLimit, hasValidEmployeeNameFormat, isValidIndonesianPhone } from "@/utils/employee-profile-validation";
import DatePicker from "@/components/ui/DatePicker";

interface EmployeeCreateFormProps {
  departments: DepartmentOption[];
  positions: PositionOption[];
}

interface EmployeeFormState {
  employeeId: string;
  fullName: string;
  email: string;
  phone: string;
  identityType: string;
  identityNumber: string;
  join_date: string;
  employmentStatus: EmploymentStatus | "";
  positionId: string;
  departmentId: string;
  workLocation: string;
}

const initialFormState: EmployeeFormState = {
  employeeId: "",
  fullName: "",
  email: "",
  phone: "",
  identityType: "",
  identityNumber: "",
  join_date: "",
  employmentStatus: "",
  positionId: "",
  departmentId: "",
  workLocation: "",
};

// The error colours carry "!" so they win over the neutral border and focus
// colours that inputClass already sets.
function fieldClassName(hasError: boolean) {
  return inputClass(hasError ? "border-red-500! focus:border-red-600! focus:ring-red-100!" : "");
}

export default function EmployeeCreateForm({ departments, positions }: EmployeeCreateFormProps) {
  const { language, t } = useLanguage();
  const copy = language === "id" ? { required: "wajib diisi", selectStatus: "Pilih status", selectDepartment: "Pilih departemen", selectPosition: "Pilih posisi", chooseDepartmentFirst: "Pilih departemen terlebih dahulu", title: "Tambah Pegawai Baru", description: "Lengkapi seluruh kolom wajib untuk membuat profil pegawai baru.", employeeName: "Nama pegawai", identity: "Informasi identitas", identityNumber: "Nomor identitas", phone: "Nomor telepon", joinDate: "Tanggal bergabung", employmentStatus: "Status kepegawaian", department: "Departemen", workLocation: "Lokasi kerja", position: "Posisi", save: "Simpan", cancel: "Batal", idRequired: "ID pegawai wajib diisi.", nameRequired: "Nama lengkap wajib diisi.", identityRequired: "Nomor identitas wajib diisi.", phoneRequired: "Nomor telepon wajib diisi.", emailRequired: "Email wajib diisi.", emailInvalid: "Format email tidak valid.", dateRequired: "Tanggal bergabung wajib diisi.", statusRequired: "Status kepegawaian wajib dipilih.", departmentRequired: "Departemen wajib dipilih.", positionRequired: "Posisi wajib dipilih.", locationRequired: "Lokasi kerja wajib diisi.", positionMismatch: "Posisi yang dipilih tidak sesuai dengan departemen.", duplicateId: "ID pegawai sudah digunakan. Gunakan ID lain.", duplicateEmail: "Email sudah digunakan.", duplicate: "ID pegawai atau email sudah digunakan.", unauthorized: "Anda tidak memiliki izin untuk menambahkan pegawai.", saveFailed: "Data pegawai belum dapat disimpan. Silakan coba lagi.", success: "Pegawai berhasil ditambahkan. Mengarahkan ke profil pegawai..." } : { required: "is required", selectStatus: "Select status", selectDepartment: "Select department", selectPosition: "Select position", chooseDepartmentFirst: "Select a department first", title: "Add a New Employee", description: "Fill in all required fields to create a new employee profile.", employeeName: "Employee name", identity: "Identity information", identityNumber: "Identity number", phone: "Phone number", joinDate: "Join date", employmentStatus: "Employment status", department: "Department", workLocation: "Work location", position: "Position", save: "Save", cancel: "Cancel", idRequired: "Employee ID is required.", nameRequired: "Full name is required.", identityRequired: "Identity number is required.", phoneRequired: "Phone number is required.", emailRequired: "Email is required.", emailInvalid: "Invalid email format.", dateRequired: "Join date is required.", statusRequired: "Employment status is required.", departmentRequired: "Department is required.", positionRequired: "Position is required.", locationRequired: "Work location is required.", positionMismatch: "The selected position does not belong to the selected department.", duplicateId: "Employee ID is already in use. Choose another ID.", duplicateEmail: "Email is already in use.", duplicate: "Employee ID or email is already in use.", unauthorized: "You do not have permission to add employees.", saveFailed: "Employee data could not be saved. Please try again.", success: "Employee added successfully. Redirecting to the employee profile..." };
  const [formData, setFormData] = useState<EmployeeFormState>(initialFormState);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [limitNotice, setLimitNotice] = useState<{ field: keyof EmployeeFormState; limit: number; digits?: boolean } | null>(null);
  const router = useRouter();
  const nameTooLong = exceedsEmployeeFieldLimit(formData.fullName, EMPLOYEE_NAME_MAX_LENGTH);
  const nameFormatInvalid = Boolean(formData.fullName.trim()) && !hasValidEmployeeNameFormat(formData.fullName);
  const nameFormatMessage = language === "id" ? "Gunakan nama tanpa gelar: hanya huruf, spasi, tanda hubung, apostrof, atau titik untuk inisial." : "Enter a name without titles, using only letters, spaces, hyphens, apostrophes, or periods for initials.";
  const locationTooLong = exceedsEmployeeFieldLimit(formData.workLocation, EMPLOYEE_LOCATION_MAX_LENGTH);
  const nameLengthMessage = language === "id" ? `Nama pegawai maksimal ${EMPLOYEE_NAME_MAX_LENGTH} karakter.` : `Employee name must be at most ${EMPLOYEE_NAME_MAX_LENGTH} characters.`;
  const locationLengthMessage = language === "id" ? `Lokasi kerja maksimal ${EMPLOYEE_LOCATION_MAX_LENGTH} karakter.` : `Work location must be at most ${EMPLOYEE_LOCATION_MAX_LENGTH} characters.`;
  const emailDomainError = language === "id" ? "Masukkan email Andima yang valid, misalnya nama.pegawai@andima.co.id." : "Enter a valid Andima email, for example name@andima.co.id.";

  const availablePositions = useMemo(
    () => positions.filter((position) => position.department_id === formData.departmentId),
    [formData.departmentId, positions]
  );

  const updateField = <K extends keyof EmployeeFormState>(field: K, value: EmployeeFormState[K]) => {
    if (typeof value === "string") {
      const limit = field === "fullName" ? EMPLOYEE_NAME_MAX_LENGTH : field === "workLocation" ? EMPLOYEE_LOCATION_MAX_LENGTH : field === "employeeId" ? EMPLOYEE_ID_MAX_LENGTH : field === "identityNumber" ? EMPLOYEE_IDENTITY_MAX_LENGTH : null;
      if (limit !== null && !allowsLimitedInput(formData[field] as string, value, limit)) {
        setLimitNotice({ field, limit });
        return;
      }
      if (field === "phone" && !allowsLimitedPhoneInput(formData.phone, value)) {
        const digits = (value.match(/[0-9]/g)?.length ?? 0) > EMPLOYEE_PHONE_MAX_DIGITS;
        setLimitNotice({ field, limit: digits ? EMPLOYEE_PHONE_MAX_DIGITS : EMPLOYEE_PHONE_MAX_LENGTH, digits });
        return;
      }
    }
    setLimitNotice((current) => current?.field === field ? null : current);
    setFormData((current) => ({ ...current, [field]: value }));
    setErrorMessage(null);
  };
  const showLimitNotice = (field: keyof EmployeeFormState) => limitNotice?.field === field && <span className="mt-1 block text-xs text-amber-700" role="status">{language === "id" ? `Maksimal ${limitNotice.limit} ${limitNotice.digits ? "digit" : "karakter"}. Input yang melebihi batas tidak ditambahkan.` : `Maximum ${limitNotice.limit} ${limitNotice.digits ? "digits" : "characters"}. Input over the limit was not added.`}</span>;

  const validateForm = () => {
    if (!formData.employeeId.trim()) return copy.idRequired;
    if (!formData.fullName.trim()) return copy.nameRequired;
    if (nameFormatInvalid) return nameFormatMessage;
    if (nameTooLong) return nameLengthMessage;
    if (!formData.identityNumber.trim()) return copy.identityRequired;
    if (!formData.phone.trim()) return copy.phoneRequired;
    if (!isValidIndonesianPhone(formData.phone)) return language === "id" ? "Masukkan nomor telepon Indonesia yang valid, misalnya 081234567890 atau +6281234567890." : "Enter a valid Indonesian phone number, for example 081234567890 or +6281234567890.";
    if (!formData.email.trim()) return copy.emailRequired;
    if (!employeeEmailForSave(formData.email)) return emailDomainError;
    if (!formData.join_date) return copy.dateRequired;
    if (!isIsoDateWithin(formData.join_date, EARLIEST_DATE, shiftLocalIsoDate(JOIN_DATE_MAX_DAYS_AHEAD))) return language === "id" ? "Tanggal bergabung harus antara tahun 2000 dan tiga bulan ke depan." : "Join date must be between 2000 and three months from today.";
    if (!formData.employmentStatus) return copy.statusRequired;
    if (!formData.departmentId) return copy.departmentRequired;
    if (!formData.positionId) return copy.positionRequired;
    if (!formData.workLocation.trim()) return copy.locationRequired;
    if (locationTooLong) return locationLengthMessage;

    const position = positions.find((item) => item.id === formData.positionId);
    if (!position || position.department_id !== formData.departmentId) {
      return copy.positionMismatch;
    }

    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const validationError = validateForm();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSubmitting(true);

    try {
      const employeeId = formData.employeeId.trim();
      const result = await createEmployeeProfile({
        ...formData, employeeId, joinDate: formData.join_date,
      });

      if (result.errorCode) {
        if (result.errorCode === "DUPLICATE_ID") {
          setErrorMessage(copy.duplicateId);
        } else if (result.errorCode === "DUPLICATE_EMAIL") {
          setErrorMessage(copy.duplicateEmail);
        } else if (result.errorCode === "23505") {
          setErrorMessage(copy.duplicate);
        } else if (result.errorCode === "42501") {
          setErrorMessage(copy.unauthorized);
        } else if (result.errorCode === "EMAIL_DOMAIN") {
          setErrorMessage(emailDomainError);
        } else if (result.errorCode === "NAME_FORMAT") {
          setErrorMessage(nameFormatMessage);
        } else if (result.errorCode === "FIELD_INVALID") {
          setErrorMessage(language === "id" ? "Periksa kembali ID pegawai, nomor identitas, nomor telepon, dan tanggal bergabung." : "Check the employee ID, identity number, phone number, and join date again.");
        } else {
          setErrorMessage(copy.saveFailed);
        }

        setIsSubmitting(false);
        return;
      }

      setSuccessMessage(copy.success);
      window.setTimeout(() => {
        router.replace(`/employees/${encodeURIComponent(employeeId)}`);
        router.refresh();
      }, 700);
    } catch {
      setErrorMessage(copy.saveFailed);
      setIsSubmitting(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      <fieldset disabled={isSubmitting}>
        <section>
          <div className="border-b border-slate-100 pb-4">
            <h2 className={modalClass.title}>{copy.title}</h2>
            <p className="mt-1 text-sm text-slate-500">{copy.description}</p>
          </div>
          <div className="mt-5 grid gap-x-5 gap-y-4 md:grid-cols-2">
            <label className="block md:col-span-2"><span className={labelClass}>{language === "id" ? "ID Pegawai" : "Employee ID"} <span className="text-red-600">*</span></span><input placeholder={language === "id" ? "mis. EMP - XXX" : "e.g. EMP - XXX"} className={fieldClassName(Boolean(errorMessage && !formData.employeeId.trim()))} value={formData.employeeId} onChange={(event) => updateField("employeeId", event.target.value)} required />{showLimitNotice("employeeId")}</label>
            <label className="block md:col-span-2"><span className={labelClass}>{copy.employeeName} <span className="text-red-600">*</span></span><input placeholder={copy.employeeName} className={fieldClassName(nameTooLong || nameFormatInvalid || Boolean(errorMessage && !formData.fullName.trim()))} value={formData.fullName} onChange={(event) => updateField("fullName", event.target.value)} aria-invalid={nameTooLong || nameFormatInvalid || undefined} aria-describedby={nameTooLong || nameFormatInvalid ? "new-employee-name-error" : undefined} required />{(nameTooLong || nameFormatInvalid) && <span id="new-employee-name-error" className="mt-1 block text-xs text-red-600" role="alert">{nameTooLong ? nameLengthMessage : nameFormatMessage}</span>}{showLimitNotice("fullName")}</label>
            <label className="block md:col-span-2"><span className={labelClass}>{copy.identity} <span className="text-red-600">*</span></span><input placeholder={copy.identityNumber} className={fieldClassName(Boolean(errorMessage && !formData.identityNumber.trim()))} value={formData.identityNumber} onChange={(event) => updateField("identityNumber", event.target.value)} required />{showLimitNotice("identityNumber")}</label>
            <label className="block"><span className={labelClass}>{copy.phone} <span className="text-red-600">*</span></span><input placeholder="081234567890" className={fieldClassName(Boolean(errorMessage && !formData.phone.trim()))} type="tel" value={formData.phone} onChange={(event) => updateField("phone", event.target.value)} required />{showLimitNotice("phone")}</label>
            <EmployeeEmailField id="new-employee-email" value={formData.email} language={language} invalid={Boolean(errorMessage && !employeeEmailForSave(formData.email))} onChange={(value) => updateField("email", value)} />
            <label className="block"><span className={labelClass}>{copy.joinDate} <span className="text-red-600">*</span></span><DatePicker triggerClassName={fieldClassName(Boolean(errorMessage && !formData.join_date))} name="join_date" ariaLabel={copy.joinDate} min={EARLIEST_DATE} max={shiftLocalIsoDate(JOIN_DATE_MAX_DAYS_AHEAD)} value={formData.join_date} onChange={(next) => updateField("join_date", next)} required /></label>
            <label className="block"><span className={labelClass}>{copy.employmentStatus} <span className="text-red-600">*</span></span><Select name="employmentStatus" required invalid={Boolean(errorMessage && !formData.employmentStatus)} placeholder={copy.selectStatus} value={formData.employmentStatus} onChange={(next) => updateField("employmentStatus", next as EmploymentStatus | "")} options={employmentStatuses.map((status) => ({ value: status, label: hrmsStatusLabel(status, language) }))} /></label>
            <label className="block"><span className={labelClass}>{copy.department} <span className="text-red-600">*</span></span><Select name="departmentId" required invalid={Boolean(errorMessage && !formData.departmentId)} placeholder={copy.selectDepartment} value={formData.departmentId} onChange={(next) => { const departmentId = next; setFormData((current) => ({ ...current, departmentId, positionId: current.positionId && positions.find((position) => position.id === current.positionId)?.department_id === departmentId ? current.positionId : "" })); }} options={departments.map((department) => ({ value: department.id, label: `${department.name} (${department.code})` }))} /></label>
            <label className="block"><span className={labelClass}>{copy.workLocation} <span className="text-red-600">*</span></span><Select name="workLocation" required invalid={Boolean(errorMessage && !formData.workLocation.trim())} placeholder={language === "id" ? "Pilih lokasi kerja" : "Select work location"} value={formData.workLocation} onChange={(next) => updateField("workLocation", next)} options={EMPLOYEE_WORK_LOCATIONS.map((location) => ({ value: location, label: location }))} /></label>
            <label className="block md:col-span-2"><span className={labelClass}>{copy.position} <span className="text-red-600">*</span></span><Select name="positionId" required invalid={Boolean(errorMessage && !formData.positionId)} disabled={!formData.departmentId} placeholder={formData.departmentId ? copy.selectPosition : copy.chooseDepartmentFirst} value={formData.positionId} onChange={(next) => updateField("positionId", next)} options={availablePositions.map((position) => ({ value: position.id, label: `${position.title} (${position.code})` }))} /></label>
          </div>
        </section>
      </fieldset>

      {errorMessage && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
          {errorMessage}
        </p>
      )}
      {successMessage && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700" role="status">
          {successMessage}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:justify-end">
        <Link
          className={buttonClass("secondary")}
          href="/employees"
        >
          {copy.cancel}
        </Link>
        <button className={buttonClass("primary")} type="submit" disabled={isSubmitting}>
          {isSubmitting ? t("saving") : copy.save}
        </button>
      </div>
    </form>
  );
}
