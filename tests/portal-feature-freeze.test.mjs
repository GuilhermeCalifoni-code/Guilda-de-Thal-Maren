// Stage B must not introduce state, UI or other responsibilities in this hook.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

test("Stage B keeps usePortalFeature byte-for-byte frozen", () => {
  const original = readFileSync(new URL("../src/features/usePortalFeature.tsx", import.meta.url));
  assert.equal(
    createHash("sha256").update(original).digest("hex"),
    "0999a3f73103c2fe4c09284dc891e4da3745d2abd3441f6ae6dca80ee3389877",
    "The Lanterna shell, auth and hall must own their own state.",
  );
});
