/**
 * The profile editor accepts Indonesian mobile/office numbers in the forms
 * commonly entered by people: 0812..., +62812..., and separators such as
 * spaces, hyphens, or parentheses. The database migration mirrors these
 * checks so a direct RPC call cannot bypass the browser validation.
 */
export function hasEmployeeNameLetter(value: string) {
  return /\p{L}/u.test(value.trim())
}

export function hasValidEmployeeNameFormat(value: string) {
  const name = value.trim()
  if (!hasEmployeeNameLetter(name) || !/^[\p{L}\p{M}\p{Zs}.'’\-‐]+$/u.test(name)) return false
  // A period is accepted after a letter or combining mark, as in "R.A.".
  return !/(?<![\p{L}\p{M}])\.|\.(?![\p{L}\p{Zs}]|$)/u.test(name)
}

// Limits for employee profile forms; database columns allow longer values.
export const EMPLOYEE_NAME_MAX_LENGTH = 55
export const EMPLOYEE_LOCATION_MAX_LENGTH = 30
export const EMPLOYEE_WORK_LOCATIONS = ['Jakarta', 'Semarang', 'Surabaya', 'Balikpapan'] as const

export function isEmployeeWorkLocation(value: string) {
  return (EMPLOYEE_WORK_LOCATIONS as readonly string[]).includes(value)
}
export const EMPLOYEE_ID_MAX_LENGTH = 50
// KTP numbers have 16 digits and passport numbers fewer, so 30 leaves room
// for separators without allowing free text.
export const EMPLOYEE_IDENTITY_MAX_LENGTH = 30
export const EMPLOYEE_PHONE_MAX_LENGTH = 20
export const EMPLOYEE_PHONE_MAX_DIGITS = 15

// Reject an over-limit edit in full. Existing long values can be shortened
// gradually without silently changing the stored value.
export function allowsLimitedInput(current: string, next: string, limit: number, kind: 'characters' | 'digits' | 'bytes' = 'characters') {
  const size = (value: string) => kind === 'digits' ? (value.match(/[0-9]/g)?.length ?? 0) : kind === 'bytes' ? new TextEncoder().encode(value).length : Array.from(value).length
  const previousSize = size(current)
  const nextSize = size(next)
  return nextSize <= limit || (previousSize > limit && nextSize < previousSize)
}

export function allowsLimitedPhoneInput(current: string, next: string) {
  const count = (value: string) => ({ chars: Array.from(value).length, digits: (value.match(/[0-9]/g)?.length ?? 0) })
  const old = count(current)
  const updated = count(next)
  if (updated.chars <= EMPLOYEE_PHONE_MAX_LENGTH && updated.digits <= EMPLOYEE_PHONE_MAX_DIGITS) return true
  return (old.chars > EMPLOYEE_PHONE_MAX_LENGTH || old.digits > EMPLOYEE_PHONE_MAX_DIGITS) && updated.chars <= old.chars && updated.digits <= old.digits && (updated.chars < old.chars || updated.digits < old.digits)
}

// PostgreSQL counts Unicode code points, while String.length counts UTF-16 units.
export function exceedsEmployeeFieldLimit(value: string, limit: number) {
  return Array.from(value.trim()).length > limit
}

export const EMPLOYEE_EMAIL_DOMAIN = '@andima.co.id'
export const EMPLOYEE_EMAIL_LOCAL_PART_MAX_BYTES = 64

export function employeeEmailLocalPart(value: string): string {
  const parts = value.split('@')
  return parts.length === 2 && `@${parts[1].toLowerCase()}` === EMPLOYEE_EMAIL_DOMAIN ? parts[0] : value
}

// Keep an unchanged legacy address intact; new or changed addresses use the
// company domain. Returning null lets the form explain invalid input.
export function employeeEmailForSave(value: string, existingEmail?: string | null): string | null {
  const input = value.trim()
  if (!input) return null
  if (existingEmail && input.toLowerCase() === existingEmail.trim().toLowerCase()) {
    return existingEmail
  }

  const address = input.includes('@') ? input : `${input}${EMPLOYEE_EMAIL_DOMAIN}`
  const parts = address.split('@')
  if (parts.length !== 2 || parts[1].toLowerCase() !== EMPLOYEE_EMAIL_DOMAIN.slice(1)) return null
  const localPart = parts[0]
  if (new TextEncoder().encode(localPart).length > EMPLOYEE_EMAIL_LOCAL_PART_MAX_BYTES || !/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/.test(localPart)) return null
  return `${localPart}${EMPLOYEE_EMAIL_DOMAIN}`
}

export function isValidIndonesianPhone(value: string) {
  const phone = value.trim()
  if (!phone) return true
  if (Array.from(phone).length > EMPLOYEE_PHONE_MAX_LENGTH) return false

  if (!/^[0-9+()\s-]+$/.test(phone)) return false
  if (/[-]{2,}/.test(phone) || /\([^)]*\(/.test(phone)) return false
  if ((phone.match(/\(/g)?.length ?? 0) !== (phone.match(/\)/g)?.length ?? 0)) return false
  if (phone.replace(/\([^()]*\)/g, '').includes('(') || phone.replace(/\([^()]*\)/g, '').includes(')')) return false
  if (/\(\s*\)/.test(phone)) return false

  const normalized = phone.replace(/[\s()-]/g, '')
  if (!/^(0[1-9]\d+|\+62[1-9]\d+)$/.test(normalized)) return false

  const digits = normalized.replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15
}
