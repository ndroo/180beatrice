// Tests for src/lib/googleKey.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPrivateKey, generateKeyPairSync } from "node:crypto";
import { readKey } from "../src/lib/googleKey.ts";

const pem = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }) as string;

test("the key reads the same however its line breaks were written", () => {
  for (const breaks of ["\n", "\\n", "\\\\n"]) {
    const key = readKey(pem.replace(/\n/g, breaks));
    assert.equal(key, pem);
    assert.doesNotThrow(() => createPrivateKey(key));
  }
});

test("a missing key is empty, not an error", () => assert.equal(readKey(undefined), ""));
