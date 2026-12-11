import assert from "node:assert/strict";
import { test } from "node:test";
import { apiError, normalize, parseQuery, readDataset } from "../lib/data-gov";

test("validates pagination and filter parameters", () => {
  const parse = (query: string) => parseQuery(new URLSearchParams(query));
  assert.equal(parse("offset=25&limit=25").offset, 25);
  assert.deepEqual(parse("field=state&value= Kerala ").filter, { field: "state", value: "Kerala" });
  assert.deepEqual(parse("state=GUJARAT&district=SURAT").location, { state: "GUJARAT", district: "SURAT" });
  for (const query of ["district=SURAT", "state=", "state=GUJARAT&district=", "state=GUJARAT&field=city&value=Surat", "offset=-1", "offset=9007199254740992", "limit=1000", "limit=50&limit=25", "field=state", "value=Kerala", "field=owner&value=A", "refresh=true", "sort=state"]) {
    assert.throws(() => parse(query));
  }
});

test("normalizes only supported public directory fields and preserves the reported total", () => {
  const result = normalize({
    title: "Directory example",
    total: "123",
    count: 1,
    field: [{ id: "State Name" }, { id: "Registration Date" }],
    records: [{ Enterprise_Name: "Example test row", "State Name": "Kerala", owner_phone: "test-private", business_address: "Upstream echoes test-key" }],
  }, ["State Name"], "test-key");
  assert.equal(result.kind, "directory");
  assert.equal(result.total, 123);
  assert.deepEqual(result.filters, ["state"]);
  assert.deepEqual(result.records, [{ enterprise: "Example test row", state: "Kerala", address: "Upstream echoes [redacted]" }]);
  assert.ok(result.columns.includes("date"));
});

test("recognizes the published UDYAM directory fields", () => {
  const fields = ["LG_ST_Code", "State", "LG_DT_Code", "District", "Pincode", "RegistrationDate", "EnterpriseName", "CommunicationAddress", "Activities"];
  const result = normalize({
    title: "List of MSME Registered Units under UDYAM",
    total: "46881155",
    field: fields.map((id) => ({ id })),
    records: [{
      EnterpriseName: "Fixture enterprise", CommunicationAddress: "Fixture business address",
      Activities: JSON.stringify([
        { NIC5DigitId: "71200", Description: "Technical testing and analysis" },
        { NIC5DigitId: "81100", Description: "Combined facilities support activities" },
      ]), State: "Kerala", District: "Fixture district",
      Pincode: "123456.0", RegistrationDate: "2026-01-01", LG_ST_Code: 32, LG_DT_Code: 100,
    }],
  });
  assert.equal(result.kind, "directory");
  assert.equal(result.total, 46881155);
  assert.deepEqual(result.columns, ["enterprise", "activity", "state", "district", "address", "pin", "date"]);
  assert.deepEqual(result.records, [{
    enterprise: "Fixture enterprise", activity: "Technical testing and analysis\nCombined facilities support activities", state: "Kerala",
    district: "Fixture district", address: "Fixture business address", pin: "123456", date: "2026-01-01",
  }]);
});

test("recognizes aggregate resources and keeps missing totals unknown", () => {
  const result = normalize({ records: [{ state: "Kerala", micro_enterprises: 10 }], count: 1 });
  assert.equal(result.kind, "summary");
  assert.equal(result.total, null);
  assert.equal(result.fetched, 1);
  assert.deepEqual(result.records, []);
  assert.equal(normalize({ records: [], total: 0 }).kind, "unknown");
  assert.throws(() => normalize({ records: null }));
});

test("keeps credentials server-side and only forwards verified field filters", async (context) => {
  const previous = {
    DATA_GOV_API_KEY: process.env.DATA_GOV_API_KEY,
    DATA_GOV_RESOURCE_ID: process.env.DATA_GOV_RESOURCE_ID,
    DATA_GOV_API_URL: process.env.DATA_GOV_API_URL,
    DATA_GOV_VERIFIED_FILTERS: process.env.DATA_GOV_VERIFIED_FILTERS,
  };
  context.after(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  delete process.env.DATA_GOV_API_KEY;
  await assert.rejects(readDataset(parseQuery(new URLSearchParams())), { code: "setup_required" });
  process.env.DATA_GOV_API_KEY = "fixture-api-credential";
  process.env.DATA_GOV_RESOURCE_ID = "fixture-resource";
  process.env.DATA_GOV_API_URL = "https://api.data.gov.in/resource";
  process.env.DATA_GOV_VERIFIED_FILTERS = "state_name";
  const fetchMock = context.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.origin, "https://api.data.gov.in");
    assert.equal(url.pathname, "/resource/fixture-resource");
    assert.equal(url.searchParams.get("api-key"), "fixture-api-credential");
    if (url.searchParams.get("offset") === "100") return new Response("fixture-api-credential", { status: 403 });
    if (url.searchParams.get("offset") === "101") return new Response("<html>Upstream response</html>");
    if (url.searchParams.get("offset") === "102") return new Response(null, { status: 302 });
    if (url.searchParams.get("offset") === "103") {
      throw new TypeError("contains fixture-api-credential", {
        cause: new AggregateError([Object.assign(new Error("hidden detail"), { code: "ECONNRESET" })]),
      });
    }
    if (url.searchParams.get("offset") === "200") return new Response(null, { status: 429 });
    if (url.searchParams.has("filters[state_name]")) {
      assert.equal(url.searchParams.get("filters[state_name]"), "Kerala");
      return Response.json({ records: [], total: 0 });
    }
    return Response.json({ records: [{ enterprise_name: "Fixture", state_name: "Kerala" }], total: 1 });
  });
  const query = parseQuery(new URLSearchParams("field=state&value=Kerala"));
  const result = await readDataset(query);
  assert.equal(result.kind, "directory");
  assert.equal(result.total, 0);
  assert.equal(JSON.stringify(result).includes("fixture-api-credential"), false);
  await readDataset(query);
  assert.equal(fetchMock.mock.callCount(), 2);
  await assert.rejects(readDataset(parseQuery(new URLSearchParams("field=enterprise&value=Fixture"))), { code: "unsupported_filter" });
  try {
    await readDataset(parseQuery(new URLSearchParams("offset=100")));
    assert.fail("Expected upstream rejection");
  } catch (error) {
    const response = apiError(error);
    assert.equal(response.status, 502);
    assert.equal((await response.text()).includes("fixture-api-credential"), false);
  }
  await assert.rejects(readDataset(parseQuery(new URLSearchParams("offset=101"))), { code: "bad_response" });
  await assert.rejects(readDataset(parseQuery(new URLSearchParams("offset=102"))), { code: "upstream_redirect" });
  await assert.rejects(readDataset(parseQuery(new URLSearchParams("offset=103"))), asyncError => {
    assert.ok(asyncError instanceof Error);
    assert.equal("connectionCode" in asyncError && asyncError.connectionCode, "ECONNRESET");
    return true;
  });
  process.env.DATA_GOV_RESOURCE_ID = "8b68ae56-84cf-4728-a0a6-1be11028dea7";
  delete process.env.DATA_GOV_VERIFIED_FILTERS;
  const locationCall = fetchMock.mock.callCount();
  fetchMock.mock.mockImplementationOnce(async () => Response.json({
    records: [{ EnterpriseName: "Baseline fixture", State: "ODISHA", District: "ANGUL" }], total: 500,
  }), locationCall);
  fetchMock.mock.mockImplementationOnce(async (url: URL) => {
    assert.equal(url.searchParams.get("filters[State]"), "GUJARAT");
    assert.equal(url.searchParams.get("filters[District]"), "SURAT");
    assert.equal(url.searchParams.get("offset"), "25");
    return Response.json({ records: [{ EnterpriseName: "Filtered fixture", State: "GUJARAT", District: "SURAT" }], total: 32 });
  }, locationCall + 1);
  const location = await readDataset(parseQuery(new URLSearchParams("state=GUJARAT&district=SURAT&offset=25")));
  assert.equal(location.total, 32);
  assert.deepEqual(location.filters, ["state", "district"]);
  assert.equal(location.records[0].district, "SURAT");
  process.env.DATA_GOV_RESOURCE_ID = "fixture-resource";
  process.env.DATA_GOV_VERIFIED_FILTERS = "state_name";
  await assert.rejects(readDataset(parseQuery(new URLSearchParams("offset=200"))), { code: "rate_limited" });
  await assert.rejects(readDataset(parseQuery(new URLSearchParams("offset=300"))), { code: "rate_limited" });
  assert.equal(fetchMock.mock.callCount(), 9);
});
