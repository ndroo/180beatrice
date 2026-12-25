import { JWT } from "google-auth-library";
import { invalidate } from "@/lib/pageCache";
import { DateTime } from "luxon";
import { getCalendarId, GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, APP_TZ, BOOKING_OWNER_EMAIL } from "@/lib/config";
import { Spot } from "@/lib/types";
import { CalendarItem, cleanCode, codeOf, opens } from "@/lib/bookingAccess";

const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/calendar"]; 
const BASE_URL = "https://www.googleapis.com/calendar/v3";

export async function getAccessToken(scopes: string[] = GOOGLE_SCOPES): Promise<string> {
  const client = new JWT({
    email: GOOGLE_CLIENT_EMAIL,
    key: GOOGLE_PRIVATE_KEY,
    scopes,
  });
  const tokenResp = await client.getAccessToken();
  const token = typeof tokenResp === "string" ? tokenResp : tokenResp?.token;
  if (!token) throw new Error("Failed to obtain Google access token");
  return token;
}

export async function createEvent(params: {
  spot: Spot;
  startIso: string;
  endIso: string;
  plate: string;
  ref: string;
  name: string;
  phone: string;
  email: string;
}): Promise<{ id: string }>
{
  const accessToken = await getAccessToken();
  const calendarId = getCalendarId(params.spot);
  const startRfc3339 = DateTime.fromISO(params.startIso, { zone: APP_TZ }).toISO({ suppressMilliseconds: true });
  const endRfc3339 = DateTime.fromISO(params.endIso, { zone: APP_TZ }).toISO({ suppressMilliseconds: true });
  if (!startRfc3339 || !endRfc3339) {
    throw new Error("Invalid start or end datetime");
  }
  const body = {
    summary: `[${params.spot}] ${params.plate} (ref ${params.ref})`,
    description: `Name: ${params.name}\nPhone: ${params.phone}\nEmail: ${params.email}\nPlate: ${params.plate}\nReference: ${params.ref}\nPay by e-transfer to andrewjohnmcgrath@gmail.com`,
    start: { dateTime: startRfc3339 },
    end: { dateTime: endRfc3339 },
    extendedProperties: {
      private: { ref: params.ref, plate: params.plate, spot: params.spot, name: params.name, phone: params.phone, email: params.email },
    },
    guestsCanInviteOthers: false,
  };
  const res = await fetch(`${BASE_URL}/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=all`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error("Google createEvent response", { status: res.status, text });
    throw new Error(`createEvent failed: ${res.status} ${text}`);
  }
  const json = await res.json();
  invalidate(`parking:${params.spot}`); // a new booking shows at once (pageCache.ts)
  return { id: json.id };
}

export async function updateEventTime(params: {
  spot: Spot;
  eventId: string;
  startIso: string;
  endIso: string;
}): Promise<void> {
  const accessToken = await getAccessToken();
  const calendarId = getCalendarId(params.spot);
  const body = {
    start: { dateTime: params.startIso, timeZone: APP_TZ },
    end: { dateTime: params.endIso, timeZone: APP_TZ },
  };
  const res = await fetch(`${BASE_URL}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(params.eventId)}?sendUpdates=all`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`updateEventTime failed: ${res.status} ${text}`);
  }
  invalidate(`parking:${params.spot}`); // a moved booking shows at once (pageCache.ts)
}

export async function deleteEvent(spot: Spot, eventId: string): Promise<void> {
  const accessToken = await getAccessToken();
  const calendarId = getCalendarId(spot);
  const res = await fetch(`${BASE_URL}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`deleteEvent failed: ${res.status} ${text}`);
  }
  invalidate(`parking:${spot}`); // a cancelled booking shows at once (pageCache.ts)
}



export interface SpotEvent extends CalendarItem { start: Date; end: Date }

// Everything in a spot's calendar that touches the given time. Holds customers' details: never send or log these as they are.
export async function listSpotEvents(spot: Spot, from: DateTime, to: DateTime): Promise<SpotEvent[]> {
  const accessToken = await getAccessToken();
  const events: SpotEvent[] = [];
  let pageToken = "";
  do {
    const url = new URL(`${BASE_URL}/calendars/${encodeURIComponent(getCalendarId(spot))}/events`);
    url.searchParams.set("timeMin", from.toISO()!);
    url.searchParams.set("timeMax", to.toISO()!);
    url.searchParams.set("singleEvents", "true");
    url.searchParams.set("maxResults", "250");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
    if (!res.ok) throw new Error(`listSpotEvents failed: ${res.status} ${await res.text()}`);
    const json = await res.json();
    // An all-day entry has a date and no time: it runs from midnight to midnight, Eastern
    const at = (t?: { dateTime?: string; date?: string }) => DateTime.fromISO(t?.dateTime || t?.date || "", { zone: APP_TZ });
    for (const e of json.items || []) {
      const start = at(e.start), end = at(e.end);
      if (start.isValid && end.isValid) events.push({ start: start.toJSDate(), end: end.toJSDate(), summary: e.summary, description: e.description, extendedProperties: e.extendedProperties });
    }
    pageToken = json.nextPageToken || "";
  } while (pageToken);
  return events;
}

export interface BookingDetails { spot: Spot; ref: string; id: string; start: string; end: string; plate: string }

// Looks in both calendars, so people don't need to know the spot. Google's search also returns partial matches, so the
// whole code and the email are checked here (bookingAccess.ts).
export async function findBooking(code: unknown, email: unknown): Promise<BookingDetails | null> {
  const ref = cleanCode(code);
  if (!ref) return null;
  const accessToken = await getAccessToken();
  const timeMin = DateTime.now().minus({ years: 1 }).toISO()!;
  const timeMax = DateTime.now().plus({ years: 1 }).toISO()!;
  for (const spot of ["northern", "southern"] as Spot[]) {
    const url = new URL(`${BASE_URL}/calendars/${encodeURIComponent(getCalendarId(spot))}/events`);
    url.searchParams.set("q", ref);
    url.searchParams.set("timeMin", timeMin);
    url.searchParams.set("timeMax", timeMax);
    url.searchParams.set("singleEvents", "true");
    const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new Error(`findBooking failed: ${res.status} ${await res.text()}`);
    const json = await res.json();
    const item = (json.items || []).find((e: CalendarItem) => opens(e, ref, email));
    if (item) {
      const plate = item.extendedProperties?.private?.plate || (item.summary?.match(/\]\s*([^(]+)\s*\(/)?.[1] || "").trim();
      return { spot, ref: codeOf(item)!, id: item.id, start: item.start?.dateTime || item.start?.date, end: item.end?.dateTime || item.end?.date, plate };
    }
  }
  return null;
}
