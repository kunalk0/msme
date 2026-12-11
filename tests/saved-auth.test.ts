import assert from "node:assert/strict";
import { test } from "node:test";
import { requireSavedAccess } from "../lib/saved-auth";

test("saved snapshot access fails closed and requires the owner password", (context) => {
  const previous = process.env.MSME_SAVED_PASSWORD;
  context.after(() => {
    if (previous === undefined) delete process.env.MSME_SAVED_PASSWORD;
    else process.env.MSME_SAVED_PASSWORD = previous;
  });
  const request = (authorization?: string) => new Request("https://example.invalid/api/saved-data", {
    headers: authorization ? { authorization } : {},
  });
  delete process.env.MSME_SAVED_PASSWORD;
  assert.equal(requireSavedAccess(request())?.status, 503);
  process.env.MSME_SAVED_PASSWORD = "testing-only-password-for-snapshot";
  const denied = requireSavedAccess(request());
  assert.equal(denied?.status, 401);
  assert.match(denied?.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(requireSavedAccess(request("Basic " + Buffer.from("someone:testing-only-password-for-snapshot").toString("base64")))?.status, 401);
  assert.equal(requireSavedAccess(request("Basic " + Buffer.from("owner:testing-only-password-for-snapshot").toString("base64"))), undefined);
});
