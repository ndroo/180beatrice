import { NextRequest } from "next/server";
import { isAvailable } from "@/lib/parkingCalendar";
import { Spot } from "@/lib/types";

export const runtime = "nodejs";

// Public: yes or no only. Who booked, and when, stays in the calendar.
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const spot = searchParams.get("spot") as Spot;
    const startIso = searchParams.get("start");
    const endIso = searchParams.get("end");
    if (!spot || !startIso || !endIso) return Response.json({ error: "spot, start, end required" }, { status: 400 });
    return Response.json({ available: await isAvailable(spot, startIso, endIso) });
  } catch (e) {
    console.error("availability failed", e);
    return Response.json({ error: "Couldn't check that time" }, { status: 500 });
  }
}
