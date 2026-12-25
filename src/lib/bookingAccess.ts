// Who may see or change a parking booking: only someone with its whole code AND the email it was booked with
// (Dec 25 2026: the code alone was enough, part of a code matched too, and the availability check returned customers'
// names, emails, phones and codes to anyone). No imports, so the tests run without installing anything.

export interface CalendarItem {
  summary?: string;
  description?: string;
  extendedProperties?: { private?: Record<string, string | undefined> };
}

const CODE = /^[A-Z0-9]{4,10}$/;

/** A typed code, tidied; null if it can't be one. */
export function cleanCode(v: unknown): string | null {
  const code = typeof v === "string" ? v.trim().toUpperCase() : "";
  return CODE.test(code) ? code : null;
}

export function cleanEmail(v: unknown): string | null {
  const email = typeof v === "string" ? v.trim().toLowerCase() : "";
  return email.length <= 254 && /^\S+@\S+$/.test(email) ? email : null;
}

/** The booking's own code: the saved field, else "[spot] PLATE (ref CODE)", else "Reference: CODE". */
export function codeOf(e: CalendarItem): string | null {
  return cleanCode(e.extendedProperties?.private?.ref
    ?? e.summary?.match(/\(ref\s+([A-Z0-9]{4,10})\)\s*$/i)?.[1]
    ?? e.description?.match(/^Reference:\s*([A-Z0-9]{4,10})\s*$/im)?.[1]);
}

export function emailOf(e: CalendarItem): string | null {
  return cleanEmail(e.extendedProperties?.private?.email ?? e.description?.match(/^Email:\s*(\S+@\S+)\s*$/im)?.[1]);
}

/** True only when the whole code and the email both match. A booking with no email on file can't be opened online. */
export function opens(e: CalendarItem, code: unknown, email: unknown): boolean {
  const c = cleanCode(code), m = cleanEmail(email);
  return !!c && !!m && codeOf(e) === c && emailOf(e) === m;
}
