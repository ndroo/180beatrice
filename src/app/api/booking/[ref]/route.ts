import { NextRequest } from "next/server";
import { findBooking, updateEventTime, deleteEvent } from "@/lib/google";
import { isAvailable } from "@/lib/parkingCalendar";
import { calculateBestPrice } from "@/lib/pricing";
import { DateTime } from "luxon";
import { APP_TZ, MAX_ADVANCE_DAYS, MAX_BOOKING_DAYS } from "@/lib/config";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ ref: string }> };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Every request sends { email } in its body (never in the address, which servers log), and it must be the one the
// booking was made with. A wrong code and a wrong email get the same answer.
const notFound = () => json({ error: "Not found" }, 404);
const failed = (what: string, e: unknown) => { console.error(`booking ${what} failed`, e); return json({ error: "Something went wrong" }, 500); };
type Body = { email?: string; startIso?: string; endIso?: string };
const read = async (req: NextRequest): Promise<Body> => (await req.json().catch(() => null)) || {};

// POST /api/booking/CODE { email } -> the booking's spot, times and plate
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const found = await findBooking((await params).ref, (await read(req)).email);
    if (!found) return notFound();
    const priceCents = calculateBestPrice(found.start, found.end).totalCents;
    return json({ ref: found.ref, spot: found.spot, start: found.start, end: found.end, plate: found.plate, priceCents });
  } catch (e) { return failed("lookup", e); }
}

// PATCH /api/booking/CODE { email, startIso, endIso } -> move or extend
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { email, startIso, endIso } = await read(req);
    if (!startIso || !endIso) return json({ error: "startIso, endIso required" }, 400);
    const found = await findBooking((await params).ref, email);
    if (!found) return notFound();
    const now = DateTime.now().setZone(APP_TZ);
    const start = DateTime.fromISO(startIso, { zone: APP_TZ });
    const end = DateTime.fromISO(endIso, { zone: APP_TZ });
    if (end <= start) return json({ error: "End must be after start" }, 400);
    if (end <= now) return json({ error: "End must be in the future" }, 400);
    if (start.diff(now, "days").days > MAX_ADVANCE_DAYS) return json({ error: `Start must be within ${MAX_ADVANCE_DAYS} days` }, 400);
    if (end.diff(start, "days").days > MAX_BOOKING_DAYS) return json({ error: `Booking duration cannot exceed ${MAX_BOOKING_DAYS} days` }, 400);
    // exclude this booking's own event, otherwise extending always "conflicts" with itself
    if (!(await isAvailable(found.spot, startIso, endIso, found.ref))) return json({ error: "Time not available" }, 409);
    await updateEventTime({ spot: found.spot, eventId: found.id, startIso, endIso });
    return json({ ok: true, spot: found.spot });
  } catch (e) { return failed("change", e); }
}

// DELETE /api/booking/CODE { email } -> cancel
export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const found = await findBooking((await params).ref, (await read(req)).email);
    if (!found) return notFound();
    await deleteEvent(found.spot, found.id);
    return json({ ok: true });
  } catch (e) { return failed("cancel", e); }
}
