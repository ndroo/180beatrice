import { readKey } from "@/lib/googleKey";
import { Spot } from "@/lib/types";

// Calendar IDs
export const CALENDAR_ID_NORTHERN = (process.env.CALENDAR_ID_NORTHERN || "").trim();
export const CALENDAR_ID_SOUTHERN = (process.env.CALENDAR_ID_SOUTHERN || "").trim();

// Google auth
export const GOOGLE_CLIENT_EMAIL = (process.env.GOOGLE_CLIENT_EMAIL || "").trim();
export const GOOGLE_PRIVATE_KEY = readKey(process.env.GOOGLE_PRIVATE_KEY);

// App settings
export const APP_TZ = "America/Toronto";
export const BOOKING_OWNER_EMAIL = (process.env.BOOKING_OWNER_EMAIL || "andrewjohnmcgrath@gmail.com").trim();
export const MAX_ADVANCE_DAYS = 30;
export const MAX_BOOKING_DAYS = 90;

export function getCalendarId(spot: Spot): string {
  return spot === "northern" ? CALENDAR_ID_NORTHERN : CALENDAR_ID_SOUTHERN;
}
