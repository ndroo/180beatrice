// A minute's memory for what the pages show from Google: the two parking calendars and the showing windows (Andrew,
// 15 Dec 2026: the home page took ~0.7 s on every visit reading them; "we should invalidate that cache if a booking is
// made updated or canceled"). Every booking write empties the part it changed (google.ts, showings.ts), so this app's own
// changes show at once; a change made straight in Google Calendar shows within the minute.
//
// Only for what's shown. The check made when someone books (isAvailable, the showing slots) always reads Google fresh,
// so a remembered answer can never let two people book the same time.
//
// One server runs the site, so one memory: a deploy starts the new version with an empty one.

type Entry = { at: number; value: Promise<unknown> };
const store = new Map<string, Entry>();

// The value for `key`: from memory if read within `ttlMs`, else from `load` (visitors arriving together share one read;
// a failed read isn't remembered).
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const hit = store.get(key);
  if (hit && now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = load();
  const entry: Entry = { at: now(), value };
  store.set(key, entry);
  value.catch(() => { if (store.get(key) === entry) store.delete(key); });
  return value;
}

// Forget everything under `prefix` ("parking:northern", "showings:"). A read already on its way still answers whoever asked
// before the change, but its answer isn't kept: it was stored as the promise it is, and that entry is gone.
export function invalidate(prefix: string): void {
  for (const key of [...store.keys()]) if (key.startsWith(prefix)) store.delete(key);
}

export const SHOWN_MS = 60_000;
