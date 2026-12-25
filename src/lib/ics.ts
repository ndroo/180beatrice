import ical from "node-ical";
import { DateTime } from "luxon";
import { getIcsUrl, APP_TZ } from "@/lib/config";
import { Spot } from "@/lib/types";
import { cached, SHOWN_MS } from "@/lib/pageCache";
import { codeOf } from "@/lib/bookingAccess";

export interface EventWindow { start: Date; end: Date; summary?: string; description?: string; };

export async function fetchIcsEvents(spot: Spot): Promise<EventWindow[]> {
  const url = getIcsUrl(spot);
  if (!url) {
    console.error(`ICS URL not configured for spot: ${spot}`);
    throw new Error(`ICS URL not configured for spot: ${spot}`);
  }
  
  try {
    const data = await ical.async.fromURL(url);
    const events: EventWindow[] = [];
    for (const k of Object.keys(data)) {
      const v = data[k] as any;
      if (v.type === 'VEVENT') {
        const start = v.start as Date;
        const end = v.end as Date;
        if (start && end) {
          events.push({ 
            start, 
            end, 
            summary: v.summary || '',
            description: v.description || ''
          });
        }
      }
    }
    return events;
  } catch (error) {
    console.error(`Error fetching ICS for ${spot}:`, error);
    throw error;
  }
}

// A spot's calendar as the pages show it: remembered a minute, emptied when a booking changes it (pageCache.ts). The
// check made when someone books (isAvailable) reads it fresh.
export function fetchIcsEventsShown(spot: Spot): Promise<EventWindow[]> {
  return cached(`ics:${spot}`, SHOWN_MS, () => fetchIcsEvents(spot));
}

export function overlaps(startA: Date, endA: Date, startB: Date, endB: Date): boolean {
  return startA < endB && startB < endA;
}

// Yes or no only, so no caller can pass someone's booking on. `excludeRef` leaves out the booking being moved. Nothing
// is logged: the entries hold customers' contact details.
export async function isAvailable(spot: Spot, startIso: string, endIso: string, excludeRef?: string): Promise<boolean> {
  const start = DateTime.fromISO(startIso, { zone: APP_TZ }).toJSDate();
  const end = DateTime.fromISO(endIso, { zone: APP_TZ }).toJSDate();
  const events = await fetchIcsEvents(spot);
  return !events.some(e => overlaps(start, end, e.start, e.end) && !(excludeRef && codeOf(e) === excludeRef));
}
