import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { readSavedCatalog, readSavedPage } from "../lib/saved-data";

test("selects saved districts and fetches their catalog and chunks at the same revision", async (context) => {
  const previous = process.env.MSME_SAVED_GITHUB_TOKEN;
  process.env.MSME_SAVED_GITHUB_TOKEN = "fixture-token";
  context.after(() => {
    if (previous === undefined) delete process.env.MSME_SAVED_GITHUB_TOKEN;
    else process.env.MSME_SAVED_GITHUB_TOKEN = previous;
  });
  const revision = "a".repeat(40);
  const chunk = gzipSync(JSON.stringify([["Example", "Fixture activity", "422001.0", "2026-01-01", "Fixture address"]]));
  const part = { path: "rows-0001.json.gz", rows: 1, sha256: createHash("sha256").update(chunk).digest("hex") };
  const sectorPart = { ...part, path: "sector-services-0001.json.gz" };
  const districts = [
    { id: "nashik", label: "Nashik", path: "nashik-snapshot" },
    { id: "aurangabad", label: "Aurangabad", path: "districts/aurangabad" },
  ];
  const file = (data: Buffer) => Response.json({ encoding: "base64", size: data.length, content: data.toString("base64") });
  context.mock.method(globalThis, "fetch", async (url: URL) => {
    if (url.pathname.endsWith("/git/ref/heads/data/nashik-index-v1")) return Response.json({ object: { sha: revision } });
    assert.equal(url.searchParams.get("ref"), revision);
    if (url.pathname.endsWith("/snapshot-index.json")) return file(Buffer.from(JSON.stringify(districts)));
    if (url.pathname.endsWith("/districts/aurangabad/catalog.json")) return file(Buffer.from(JSON.stringify({
      name: "Aurangabad fixture", source: "fixture", state: "MAHARASHTRA", district: "Aurangabad",
      columns: ["EnterpriseName", "Activities", "Pincode", "RegistrationDate", "CommunicationAddress"],
      total: 1, coverage: {}, parts: [part], activities: {}, sectors: { services: { rows: 1, parts: [sectorPart] } },
    })));
    assert.match(url.pathname, /\/districts\/aurangabad\/(?:rows|sector-services)-0001\.json\.gz$/);
    return file(chunk);
  });
  const catalog = await readSavedCatalog("aurangabad");
  assert.equal(catalog.districtId, "aurangabad");
  assert.deepEqual(catalog.districts.map((district) => district.id), ["nashik", "aurangabad"]);
  assert.deepEqual((await readSavedPage(1, "", "aurangabad")).rows[0], ["Example", "Fixture activity", "422001", "2026-01-01", "Fixture address"]);
  assert.deepEqual(catalog.sectors, [{ sector: "services", rows: 1 }]);
  const filtered = await readSavedPage(1, "", "aurangabad", "services");
  assert.equal(filtered.total, 1);
  assert.equal(filtered.rows[0][0], "Example");
  await assert.rejects(readSavedPage(1, "", "aurangabad", "manufacturing"), { status: 404 });
  await assert.rejects(readSavedCatalog("missing"), { status: 404 });
});
