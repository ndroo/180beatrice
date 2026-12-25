import { DateTime } from "luxon";
import { listSpotEvents } from "@/lib/google";
import { APP_TZ } from "@/lib/config";
import { Spot } from "@/lib/types";
import { cached, SHOWN_MS } from "@/lib/pageCache";
import { codeOf } from "@/lib/bookingAccess";

// The two parking calendars, read with the site's own Google key (Dec 25 2026: they were read through Google's private
// calendar links, which open the whole calendar, customers' details included, for anyone who has them).

// A spot's calendar as the pages show it: remembered a minute, emptied when a booking changes it (pageCache.ts). The
// check made when someone books (isAvailable) reads it fresh. The pages show 120 days ahead.
export function spotEventsShown(spot: Spot) {
  const now = DateTime.now();
  return cached(`parking:${spot}`, SHOWN_MS, () => listSpotEvents(spot, now.minus({ days: 2 }), now.plus({ days: 200 })));
}

// Yes or no only, so no caller can pass someone's booking on. `excludeRef` leaves out the booking being moved. Nothing
// is logged: the entries hold customers' contact details.
export async function isAvailable(spot: Spot, startIso: string, endIso: string, excludeRef?: string): Promise<boolean> {
  const start = DateTime.fromISO(startIso, { zone: APP_TZ });
  const end = DateTime.fromISO(endIso, { zone: APP_TZ });
  if (!start.isValid || !end.isValid || end <= start) throw new Error("isAvailable: not a time range");
  const events = await listSpotEvents(spot, start, end);
  return !events.some(e => e.start < end.toJSDate() && e.end > start.toJSDate() && !(excludeRef && codeOf(e) === excludeRef));
}
