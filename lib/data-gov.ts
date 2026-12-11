import { businessFields, type Business, type Dataset, type Field } from "./schema";

class UpstreamError extends Error {
  constructor(public code: string, message: string, public status: number, public connectionCode?: string) {
    super(message);
  }
}

const connectionCodes = new Set([
  "EAI_AGAIN", "ENOTFOUND", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT",
  "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET",
  "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "ERR_TLS_CERT_ALTNAME_INVALID", "EPROTO",
]);

function connectionCode(error: unknown): string {
  const details = object(error);
  const code = details?.code;
  if (typeof code === "string" && connectionCodes.has(code)) return code;
  const cause = object(details?.cause);
  const attempts = cause instanceof AggregateError ? cause.errors : [cause];
  for (const attempt of attempts) {
    const attemptCode = object(attempt)?.code;
    if (typeof attemptCode === "string" && connectionCodes.has(attemptCode)) return attemptCode;
  }
  return "UNKNOWN";
}

type Query = { offset: number; limit: number; refresh: boolean; filter?: { field: Field; value: string }; location?: { state: string; district?: string } };
const limits = [1, 10, 25, 50, 100];
const fieldNames = Object.keys(businessFields) as Field[];

export function parseQuery(params: URLSearchParams): Query {
  const invalid = () => new UpstreamError("invalid_query", "Use a valid offset, page size, refresh flag and filter.", 400);
  const allowed = new Set(["offset", "limit", "refresh", "field", "value", "state", "district"]);
  for (const key of params.keys()) {
    if (!allowed.has(key) || params.getAll(key).length !== 1) throw invalid();
  }
  const offset = params.get("offset") ?? "0";
  const limit = params.get("limit") ?? "25";
  const refresh = params.get("refresh") ?? "0";
  const field = params.get("field");
  const value = params.get("value")?.trim();
  const state = params.get("state")?.trim();
  const district = params.get("district")?.trim();
  const validFilterValue = (input: string | undefined) => input && input.length <= 150 && !/[\x00-\x1f]/.test(input);
  if (!/^\d+$/.test(offset) || !Number.isSafeInteger(Number(offset)) ||
      !/^\d+$/.test(limit) || !limits.includes(Number(limit)) || !/^[01]$/.test(refresh)) throw invalid();
  if ((field !== null || value !== undefined) &&
      (!field || !fieldNames.includes(field as Field) || !validFilterValue(value))) throw invalid();
  if ((state !== undefined || district !== undefined) &&
      (!validFilterValue(state) || (district !== undefined && !validFilterValue(district)) || field !== null)) throw invalid();
  return {
    offset: Number(offset), limit: Number(limit), refresh: refresh === "1",
    filter: field && value ? { field: field as Field, value } : undefined,
    location: state ? { state, district } : undefined,
  };
}

type JsonObject = Record<string, unknown>;
function object(value: unknown): JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : null;
}

function normalizeField(id: string) {
  return id.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function count(value: unknown): number | null {
  if (typeof value !== "number" && !(typeof value === "string" && /^\d+$/.test(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function activityText(value: unknown): string {
  let entries = value;
  if (typeof value === "string") {
    if (!value.trimStart().startsWith("[")) return value;
    try {
      entries = JSON.parse(value);
    } catch {
      return value;
    }
  }
  if (!Array.isArray(entries)) return "";
  const descriptions = entries.flatMap((entry) => {
    const description = typeof entry === "string" ? entry : object(entry)?.Description;
    return typeof description === "string" && description.trim() ? [description.trim()] : [];
  });
  return [...new Set(descriptions)].join("\n");
}

export function normalize(payload: unknown, verified: string[] = [], secret = ""): Dataset & { mapping: Partial<Record<Field, string>> } {
  const data = object(payload);
  if (!data || !Array.isArray(data.records)) {
    throw new UpstreamError("bad_response", "Data.gov.in returned an unexpected response.", 502);
  }
  const sanitize = (value: string) => secret ? value.replaceAll(secret, "[redacted]") : value;
  const rows = data.records.map(object).filter((row): row is JsonObject => row !== null);
  const declared = Array.isArray(data.field) ? data.field : Array.isArray(data.fields) ? data.fields : [];
  const ids = [...new Set([
    ...declared.map((item) => typeof item === "string" ? item : object(item)?.id),
    ...rows.flatMap(Object.keys),
  ].filter((id): id is string => typeof id === "string" && id.length <= 200))];
  const mapping: Partial<Record<Field, string>> = {};
  const columns = fieldNames.filter((field) => {
    const aliases: readonly string[] = businessFields[field].aliases;
    const id = ids.find((candidate) => aliases.includes(normalizeField(candidate)));
    if (id === undefined) return false;
    mapping[field] = id;
    return true;
  });
  const kind = mapping.enterprise || mapping.registration ? "directory" : ids.length || rows.length ? "summary" : "unknown";
  const records = kind === "directory" ? rows.map((row) => {
    const record: Business = {};
    for (const field of columns) {
      const value = row[mapping[field]!];
      const raw = field === "activity" ? activityText(value) : value;
      if (typeof raw === "string" || typeof raw === "number") {
        const text = sanitize(String(raw)).trim();
        if (text) record[field] = field === "pin" ? text.replace(/^(\d{6})\.0+$/, "$1") : text;
      }
    }
    return record;
  }) : [];
  return {
    kind, title: typeof data.title === "string" ? sanitize(data.title) : null,
    total: count(data.total), fields: ids.map(sanitize), columns: kind === "directory" ? columns : [],
    filters: kind === "directory" ? columns.filter((field) => verified.includes(mapping[field]!)) : [],
    records, fetched: data.records.length, lastSuccess: new Date().toISOString(), mapping,
  };
}

function configuration() {
  const key = process.env.DATA_GOV_API_KEY?.trim();
  const resource = process.env.DATA_GOV_RESOURCE_ID?.trim();
  if (!key || !resource) throw new UpstreamError("setup_required", "Add the server-side API key and resource ID to connect your dataset.", 503);
  let base: URL;
  try {
    base = new URL(process.env.DATA_GOV_API_URL?.trim() || "https://api.data.gov.in/resource");
  } catch {
    throw new UpstreamError("invalid_config", "Set a valid Data.gov.in API URL and resource ID.", 503);
  }
  if (base.origin !== "https://api.data.gov.in" || !/^\/resource\/?$/.test(base.pathname) ||
      base.username || base.password || base.search || base.hash || !/^[\w-]{1,100}$/.test(resource)) {
    throw new UpstreamError("invalid_config", "Set a valid Data.gov.in API URL and resource ID.", 503);
  }
  base.pathname = "/resource/" + resource;
  const verified = (process.env.DATA_GOV_VERIFIED_FILTERS ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  // The live State + District filter and pagination probe passed for this resource.
  if (resource === "8b68ae56-84cf-4728-a0a6-1be11028dea7") verified.push("State", "District");
  return { base, key, verified: [...new Set(verified)] };
}

type Result = ReturnType<typeof normalize>;
const cache = new Map<string, { result: Result; time: number }>();
const pending = new Map<string, Promise<Result>>();
const ttl = 60_000;
let retryAt = 0;

async function fetchPage({ base, key, verified }: ReturnType<typeof configuration>, query: Query, upstreamFilters: ReadonlyArray<readonly [string, string]> = []): Promise<Result> {
  const url = new URL(base);
  url.search = new URLSearchParams({ format: "json", offset: String(query.offset), limit: String(query.limit) }).toString();
  for (const [id, value] of upstreamFilters) url.searchParams.set("filters[" + id + "]", value);
  const cacheKey = JSON.stringify([url.href, verified]);
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.time < (query.refresh ? 8_000 : ttl)) return hit.result;
  const active = pending.get(cacheKey);
  if (active) return active;
  if (Date.now() < retryAt) throw new UpstreamError("rate_limited", "Data.gov.in is rate limiting requests. Try again shortly.", 429);

  const request = (async () => {
    url.searchParams.set("api-key", key);
    const signal = AbortSignal.timeout(8_000);
    let result: Result;
    try {
      const response = await fetch(url, { cache: "no-store", redirect: "manual", signal });
      if (response.status >= 300 && response.status < 400) {
        throw new UpstreamError("upstream_redirect", "Data.gov.in redirected the API request. Check that the resource’s API endpoint is active.", 502);
      }
      if (response.status === 429) {
        const hint = response.headers.get("retry-after");
        const delay = hint && /^\d+$/.test(hint) ? Number(hint) * 1000 : hint ? Date.parse(hint) - Date.now() : 0;
        retryAt = Date.now() + Math.max(5_000, Math.min(300_000, delay || 30_000));
        throw new UpstreamError("rate_limited", "Data.gov.in is rate limiting requests. Try again shortly.", 429);
      }
      if ([400, 401, 403, 404].includes(response.status)) {
        throw new UpstreamError("access_error", "Data.gov.in rejected the request. Check the API key, resource ID and dataset access.", 502);
      }
      if (!response.ok) throw new UpstreamError("unavailable", "Data.gov.in is temporarily unavailable.", 502);
      let payload: unknown;
      try {
        payload = await response.json();
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        throw new UpstreamError("bad_response", "Data.gov.in returned a response that was not valid JSON.", 502);
      }
      const body = object(payload);
      if (body && !Array.isArray(body.records) && /invalid.*(?:api.?key|credential)|unauthori[sz]ed|access denied/i.test(String(body.message ?? ""))) {
        throw new UpstreamError("access_error", "Data.gov.in rejected the request. Check the API key and dataset access.", 502);
      }
      result = normalize(payload, verified, key);
    } catch (error) {
      if (error instanceof UpstreamError) throw error;
      if (signal.aborted) throw new UpstreamError("timeout", "Data.gov.in took too long to respond. Try again shortly.", 504);
      const code = connectionCode(error);
      console.warn("Data.gov.in request failed", { code });
      throw new UpstreamError("upstream_connection_failed", "The deployment could not complete the connection to Data.gov.in.", 502, code);
    }
    cache.delete(cacheKey);
    if (cache.size >= 80) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, { result, time: Date.now() });
    return result;
  })();
  pending.set(cacheKey, request);
  try {
    return await request;
  } finally {
    pending.delete(cacheKey);
  }
}

export async function readDataset(query: Query): Promise<Dataset> {
  const config = configuration();
  let sample: Result | undefined;
  const requested: Array<readonly [Field, string]> = [];
  if (query.filter) requested.push([query.filter.field, query.filter.value]);
  if (query.location) {
    requested.push(["state", query.location.state]);
    if (query.location.district) requested.push(["district", query.location.district]);
  }
  const upstreamFilters: Array<readonly [string, string]> = [];
  if (requested.length) {
    sample = await fetchPage(config, { offset: 0, limit: 25, refresh: false });
    for (const [field, value] of requested) {
      const id = sample.mapping[field];
      if (!id || !sample.filters.includes(field)) {
        throw new UpstreamError("unsupported_filter", "This dataset has not been verified to support that filter.", 400);
      }
      upstreamFilters.push([id, value]);
    }
  }
  const result = await fetchPage(config, query, upstreamFilters);
  if (query.location && result.records.some((record) => requested.some(([field, value]) =>
    record[field]?.toLowerCase() !== value.toLowerCase()
  ))) throw new UpstreamError("filter_mismatch", "Data.gov.in returned records outside the selected location.", 502);
  return {
    kind: result.kind === "unknown" && sample ? sample.kind : result.kind,
    columns: result.columns.length || !sample ? result.columns : sample.columns,
    filters: sample?.filters ?? result.filters,
    title: result.title ?? sample?.title ?? null,
    total: result.total, fields: result.fields.length || !sample ? result.fields : sample.fields,
    records: result.records, fetched: result.fetched, lastSuccess: result.lastSuccess,
  };
}

export async function verifyLocationFilters() {
  const config = configuration();
  const query = { offset: 0, limit: 2, refresh: false };
  const baseline = await fetchPage(config, query);
  const { state, district } = baseline.mapping;
  if (baseline.kind !== "directory" || !state || !district) {
    throw new UpstreamError("missing_location_fields", "The dataset did not provide a state and district field.", 409);
  }
  const example = baseline.records.find((record) => record.state && record.district);
  if (!example?.state || !example.district) {
    throw new UpstreamError("missing_location_values", "The sample did not contain an enterprise with both a state and district.", 409);
  }
  const stateValue = example.state;
  const districtValue = example.district;
  const stateFilter = [state, stateValue] as const;
  const districtFilter = [district, districtValue] as const;
  const both = [stateFilter, districtFilter];
  const [byState, byDistrict, combined, next] = await Promise.all([
    fetchPage(config, query, [stateFilter]),
    fetchPage(config, query, [districtFilter]),
    fetchPage(config, query, both),
    fetchPage(config, { ...query, offset: query.limit }, both),
  ]);
  const matchesState = (record: Business) => record.state === stateValue;
  const matchesDistrict = (record: Business) => record.district === districtValue;
  const passes = (page: Result, matches: (record: Business) => boolean) =>
    baseline.total !== null && page.total !== null && page.total > 0 && page.total < baseline.total &&
    page.records.length > 0 && page.records.every(matches);
  const matchesBoth = (record: Business) => matchesState(record) && matchesDistrict(record);
  const statePassed = passes(byState, matchesState);
  const districtPassed = passes(byDistrict, matchesDistrict);
  const combinedPassed = passes(combined, matchesBoth) && combined.total! <= Math.min(byState.total ?? 0, byDistrict.total ?? 0);
  const paginationPassed = combinedPassed && combined.total! > query.limit && next.total === combined.total &&
    next.records.length > 0 && next.records.every(matchesBoth) &&
    JSON.stringify(next.records) !== JSON.stringify(combined.records);
  return {
    fields: { state, district }, values: { state: stateValue, district: districtValue },
    totals: { unfiltered: baseline.total, state: byState.total, district: byDistrict.total, combined: combined.total, nextPage: next.total },
    checks: { state: statePassed, district: districtPassed, combined: combinedPassed, pagination: paginationPassed },
    verified: statePassed && districtPassed && combinedPassed && paginationPassed,
  };
}

export async function verifyActivityFilter() {
  const config = configuration();
  const query = { offset: 0, limit: 2, refresh: false };
  const baseline = await fetchPage(config, query);
  const { activity, state, district } = baseline.mapping;
  const example = baseline.records.find((record) => record.activity && record.state && record.district);
  if (!activity || !state || !district || !example?.activity || !example.state || !example.district) {
    throw new UpstreamError("missing_activity_fields", "The sample did not provide an activity with a state and district.", 409);
  }

  const description = example.activity.split("\n")[0];
  const byActivity = [activity, description] as const;
  const byState = [state, example.state] as const;
  const byDistrict = [district, example.district] as const;
  const [national, stateSample, districtSample, stateMatches, districtMatches] = await Promise.all([
    fetchPage(config, query, [byActivity]),
    fetchPage(config, query, [byState]),
    fetchPage(config, query, [byState, byDistrict]),
    fetchPage(config, query, [byState, byActivity]),
    fetchPage(config, query, [byState, byDistrict, byActivity]),
  ]);
  const passes = (page: Result, unfiltered: Result, matchesLocation: (record: Business) => boolean) =>
    unfiltered.total !== null && page.total !== null && page.total > 0 && page.total < unfiltered.total &&
    page.records.length > 0 && page.records.every((record) => matchesLocation(record) &&
      Boolean(record.activity?.split("\n").includes(description)));
  const checks = {
    national: passes(national, baseline, () => true),
    state: passes(stateMatches, stateSample, (record) => record.state === example.state),
    district: passes(districtMatches, districtSample, (record) => record.state === example.state && record.district === example.district),
  };
  return { description, state: example.state, district: example.district, checks, verified: Object.values(checks).every(Boolean) };
}

export function apiError(error: unknown, includeConnectionCode = false) {
  const known = error instanceof UpstreamError ? error : new UpstreamError("unexpected", "The request could not be completed.", 500);
  return Response.json({
    code: known.code,
    error: known.message,
    connectionCode: includeConnectionCode ? known.connectionCode : undefined,
  }, { status: known.status, headers: { "Cache-Control": "no-store" } });
}
