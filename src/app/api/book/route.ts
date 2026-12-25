import { NextRequest } from "next/server";
import { isAvailable } from "@/lib/parkingCalendar";
import { createEvent } from "@/lib/google";
import { calculateBestPrice, formatPrice } from "@/lib/pricing";
import { notifyParkingBooked } from "@/lib/notify";
import { Spot } from "@/lib/types";
import { customAlphabet } from "nanoid";
import { DateTime } from "luxon";
import { APP_TZ, MAX_ADVANCE_DAYS, MAX_BOOKING_DAYS } from "@/lib/config";

export const runtime = "nodejs";

const nano = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 6);

export async function POST(req: NextRequest) {
  try {
    const { spot, startIso, endIso, plate, name, phone, email } = await req.json() as { spot: Spot; startIso: string; endIso: string; plate: string; name: string; phone: string; email: string };
    if (!spot || !startIso || !endIso || !plate || !name || !phone || !email) {
      return new Response(JSON.stringify({ error: "spot, startIso, endIso, plate, name, phone, email required" }), { status: 400 });
    }

    // Date constraints with smart "now" handling
    const now = DateTime.now().setZone(APP_TZ);
    let start = DateTime.fromISO(startIso, { zone: APP_TZ });
    let end = DateTime.fromISO(endIso, { zone: APP_TZ });

    // A "start now" booking is usually submitted a few minutes after the page loaded, so the
    // start is slightly in the past. Move it to now and push the end by the same amount, so
    // the person gets the full duration they chose.
    if (start <= now.plus({ minutes: 5 })) {
      const bumped = now.plus({ minutes: 1 });
      end = end.plus(bumped.diff(start));
      start = bumped;
    }
    if (start.diff(now, 'days').days > MAX_ADVANCE_DAYS) {
      return new Response(JSON.stringify({ error: `Start must be within ${MAX_ADVANCE_DAYS} days` }), { status: 400 });
    }
    if (end <= start) {
      return new Response(JSON.stringify({ error: "End must be after start" }), { status: 400 });
    }

    // Check maximum booking duration (90 days)
    const durationDays = end.diff(start, 'days').days;
    if (durationDays > MAX_BOOKING_DAYS) {
      return new Response(JSON.stringify({ error: `Booking duration cannot exceed ${MAX_BOOKING_DAYS} days` }), { status: 400 });
    }

    // Use the potentially adjusted start time
    const finalStartIso = start.toISO({ suppressMilliseconds: true })!;
    const finalEndIso = end.toISO({ suppressMilliseconds: true })!;
    
    if (!(await isAvailable(spot, finalStartIso, finalEndIso))) {
      return new Response(JSON.stringify({ error: "Time not available" }), { status: 409 });
    }

    const ref = nano();
    let id: string;
    try {
      const result = await createEvent({ spot, startIso: finalStartIso, endIso: finalEndIso, plate, ref, name, phone, email });
      id = result.id;
    } catch (err: any) {
      console.error("createEvent error", {
        spot,
        startIso,
        endIso,
        hasPlate: !!plate,
        hasEmail: !!email,
        hasName: !!name,
        owner: process.env.BOOKING_OWNER_EMAIL,
        calendarId: spot,
        message: err?.message,
      });
      return new Response(JSON.stringify({ error: "Your booking didn't go through. Please try again." }), { status: 502 });
    }
    const price = calculateBestPrice(finalStartIso, finalEndIso);
    await notifyParkingBooked({ spot, ref, name, email, phone, plate, startIso: finalStartIso, endIso: finalEndIso, price: formatPrice(price.totalCents), manageUrl: `${req.nextUrl.origin}/parking/manage` });
    return new Response(JSON.stringify({ ref, eventId: id, priceCents: price.totalCents }), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error("book failed", e);
    return new Response(JSON.stringify({ error: "Your booking didn't go through. Please try again." }), { status: 500 });
  }
}


