// Tests for src/lib/bookingAccess.ts, and that no public address hands out calendar entries. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { codeOf, emailOf, opens } from "../src/lib/bookingAccess.ts";

const booking = {
  summary: "[northern] TESTPLATE (ref QWERT2)",
  description: "Name: Pat\nPhone: 555-0100\nEmail: pat@example.com\nPlate: TESTPLATE\nReference: QWERT2",
  extendedProperties: { private: { ref: "QWERT2", email: "Pat@Example.com" } },
};

test("the whole code and the booking's email open it, however they're typed", () => {
  assert.equal(opens(booking, "QWERT2", "pat@example.com"), true);
  assert.equal(opens(booking, " qwert2 ", " PAT@example.COM "), true);
});

test("the code alone, or with someone else's email, doesn't", () => {
  for (const email of [undefined, null, "", "x@example.com", "pat", {}, ["pat@example.com"]]) assert.equal(opens(booking, "QWERT2", email), false);
});

test("part of the code, the plate or the spot doesn't", () => {
  for (const code of ["", "T", "QWER", "QWERT", "TESTPLATE", "NORTHERN", "REF", undefined]) assert.equal(opens(booking, code, "pat@example.com"), false, String(code));
});

test("an older booking with only the calendar text works the same way", () => {
  const older = { summary: booking.summary, description: booking.description };
  assert.deepEqual([codeOf(older), emailOf(older)], ["QWERT2", "pat@example.com"]);
  assert.equal(opens(older, "QWERT2", "pat@example.com"), true);
  assert.equal(opens(older, "QWERT2", "x@example.com"), false);
});

test("an entry with no code or no email can't be opened", () => {
  assert.equal(opens({ summary: "RESERVED tenant" }, "RESERVED", "pat@example.com"), false);
  assert.equal(opens({ summary: booking.summary }, "QWERT2", "pat@example.com"), false);
});

test("the availability check and a refused booking never pass calendar entries on", () => {
  const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
  for (const p of ["app/api/availability/route.ts", "app/api/book/route.ts"]) assert.doesNotMatch(src(p), /conflicts|\bsummary\b|\bdescription\b/, p);
  assert.match(src("lib/parkingCalendar.ts"), /isAvailable\([^)]*\): Promise<boolean>/, "isAvailable answers yes or no");
});

test("no private calendar link is saved in the code", () => {
  for (const f of ["README.md", ".env.example", "config/deploy.yml", ".github/workflows/deploy-home.yml", "src/lib/config.ts"])
    assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), /calendar\/ical\/|ICS_URL/, f);
});
