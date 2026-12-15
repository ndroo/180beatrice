// Tests for src/lib/pageCache.ts. Run: npm test (Node 22+, which runs TypeScript directly).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cached, invalidate } from "../src/lib/pageCache.ts";

const clock = () => { let t = 1_000; return { now: () => t, add: (ms: number) => { t += ms; } }; };
const counter = (value = "v") => { let n = 0; return { load: async () => { n++; return `${value}${n}`; }, calls: () => n }; };

test("a read within the minute comes from memory; after it, from the source again", async () => {
  const c = clock(), src = counter();
  assert.equal(await cached("t1:a", 60_000, src.load, c.now), "v1");
  c.add(59_000);
  assert.equal(await cached("t1:a", 60_000, src.load, c.now), "v1");
  assert.equal(src.calls(), 1);
  c.add(2_000);
  assert.equal(await cached("t1:a", 60_000, src.load, c.now), "v2");
});

test("a booking made, moved or cancelled empties it at once", async () => {
  const c = clock(), src = counter();
  await cached("t2:ics:northern", 60_000, src.load, c.now);
  invalidate("t2:ics:northern");
  assert.equal(await cached("t2:ics:northern", 60_000, src.load, c.now), "v2", "read fresh right after the change");
});

test("emptying one calendar leaves the other", async () => {
  const c = clock(), n = counter("n"), s = counter("s");
  await cached("t3:ics:northern", 60_000, n.load, c.now); await cached("t3:ics:southern", 60_000, s.load, c.now);
  invalidate("t3:ics:northern");
  await cached("t3:ics:northern", 60_000, n.load, c.now); await cached("t3:ics:southern", 60_000, s.load, c.now);
  assert.deepEqual([n.calls(), s.calls()], [2, 1]);
});

test("a read already on its way when a booking is made never puts the old answer back", async () => {
  const c = clock();
  let release!: (v: string) => void;
  const slow = () => new Promise<string>((r) => { release = r; });
  const first = cached("t4:w", 60_000, slow, c.now);
  invalidate("t4:");
  const fresh = cached("t4:w", 60_000, async () => "after", c.now);
  release("before");
  assert.equal(await first, "before", "who asked before the booking gets what was there");
  assert.equal(await fresh, "after");
  assert.equal(await cached("t4:w", 60_000, async () => "again", c.now), "after", "and the memory holds the new answer");
});

test("visitors arriving together share one read", async () => {
  const c = clock(), src = counter();
  const [a, b] = await Promise.all([cached("t5:x", 60_000, src.load, c.now), cached("t5:x", 60_000, src.load, c.now)]);
  assert.deepEqual([a, b, src.calls()], ["v1", "v1", 1]);
});

test("a failed read isn't remembered", async () => {
  const c = clock();
  await assert.rejects(cached("t6:x", 60_000, async () => { throw new Error("google down"); }, c.now));
  assert.equal(await cached("t6:x", 60_000, async () => "ok", c.now), "ok");
});
