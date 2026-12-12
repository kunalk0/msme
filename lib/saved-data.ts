import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { activityText } from "./record-fields";
import { isSavedSector, savedSectors, type SavedSector } from "./saved-sectors";

type Part = { path: string; rows: number; sha256: string };
type Index = { rows: number; parts: Part[] };
type Catalog = {
  name: string; source: string; state: string; district: string; columns: string[];
  total: number; coverage: Record<string, number>; parts: Part[];
  activities: Record<string, Index & { description: string }>;
  sectors?: Partial<Record<SavedSector, Index>>;
};

const repository = "kunalk0/msme-private-data";
const originalRevision = "12d9e0130aca7f4cc505a998c7d82e3bcc36a864";
const pageSize = 25;
const branch = "data/nashik-index-v1";
type Snapshot = { id: string; label: string; path: string };
const nashik: Snapshot = { id: "nashik", label: "Nashik", path: "nashik-snapshot" };
const catalogRequests = new Map<string, Promise<Catalog>>();
let libraryRequest: { expires: number; value: Promise<{ revision: string; snapshots: Snapshot[] }> } | undefined;

export class SavedDataError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function github(path: string, revision?: string) {
  const token = process.env.MSME_SAVED_GITHUB_TOKEN?.trim();
  if (!token) throw new SavedDataError("The owner must configure the private snapshot connection.", 503);
  const url = new URL(`https://api.github.com/repos/${repository}/${path}`);
  if (revision) url.searchParams.set("ref", revision);
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
  });
  return response;
}

async function asset(path: string, revision: string) {
  const response = await github("contents/" + path, revision);
  if (!response.ok) throw new SavedDataError("The private snapshot could not be fetched from GitHub.", 502);
  const file = await response.json() as { encoding?: string; content?: string; size?: number };
  if (file.encoding !== "base64" || typeof file.content !== "string" || typeof file.size !== "number" || file.size > 1_000_000) {
    throw new SavedDataError("The private snapshot file has an unexpected format.", 502);
  }
  const buffer = Buffer.from(file.content, "base64");
  if (buffer.length !== file.size) throw new SavedDataError("The private snapshot file was incomplete.", 502);
  return buffer;
}

async function loadLibrary() {
  const response = await github("git/ref/heads/" + branch);
  if (!response.ok) throw new SavedDataError("The private data branch is unavailable.", 502);
  const ref = await response.json() as { object?: { sha?: string } };
  const revision = ref.object?.sha;
  if (!revision || !/^[0-9a-f]{40}$/.test(revision)) throw new SavedDataError("The private data revision is invalid.", 502);
  if (revision === originalRevision) return { revision, snapshots: [nashik] };
  const snapshots = JSON.parse((await asset("snapshot-index.json", revision)).toString()) as Snapshot[];
  if (!Array.isArray(snapshots) || snapshots.length === 0 || snapshots.some((entry) =>
    !entry || typeof entry.id !== "string" || !/^[a-z0-9-]{1,80}$/.test(entry.id) ||
    typeof entry.label !== "string" || (entry.path !== "districts/" + entry.id &&
      !(entry.id === nashik.id && entry.path === nashik.path))
  ) || new Set(snapshots.map((entry) => entry.id)).size !== snapshots.length) {
    throw new SavedDataError("The private snapshot index is invalid.", 502);
  }
  return { revision, snapshots };
}

function library() {
  if (!libraryRequest || Date.now() >= libraryRequest.expires) {
    const value = loadLibrary().catch((error) => {
      if (libraryRequest?.value === value) libraryRequest = undefined;
      throw error;
    });
    libraryRequest = { expires: Date.now() + 60_000, value };
  }
  return libraryRequest.value;
}

async function catalog(district: string) {
  const { revision, snapshots } = await library();
  const selection = snapshots.find((snapshot) => snapshot.id === (district || nashik.id)) ?? (!district ? snapshots[0] : undefined);
  if (!selection) throw new SavedDataError("That district is unavailable in Saved data.", 404);
  const key = revision + "/" + selection.path;
  let promise = catalogRequests.get(key);
  if (!promise) {
    if (catalogRequests.size >= 16) catalogRequests.delete(catalogRequests.keys().next().value!);
    promise = asset(selection.path + "/catalog.json", revision).then((buffer) => JSON.parse(buffer.toString()) as Catalog).catch((error) => {
      catalogRequests.delete(key);
      throw error;
    });
    catalogRequests.set(key, promise);
  }
  return { data: await promise, revision, selection, snapshots };
}

export async function readSavedCatalog(district = "") {
  const { data, selection, snapshots } = await catalog(district);
  return {
    name: data.name, source: data.source, state: data.state, district: data.district,
    districtId: selection.id, districts: snapshots.map(({ id, label }) => ({ id, label })),
    total: data.total, pageSize, activityCoverage: data.coverage,
    sectors: (Object.keys(savedSectors) as SavedSector[]).flatMap((sector) => {
      const entry = data.sectors?.[sector];
      return entry ? [{ sector, rows: entry.rows }] : [];
    }),
    activities: Object.entries(data.activities).map(([code, entry]) => ({ code, description: entry.description, rows: entry.rows })),
  };
}

export async function readSavedPage(page: number, code: string, district = "", sector = "") {
  const { data, revision, selection } = await catalog(district);
  const index = sector ? (isSavedSector(sector) ? data.sectors?.[sector] : undefined) :
    code ? data.activities[code] : { rows: data.total, parts: data.parts };
  if (!index) throw new SavedDataError("That activity or sector is unavailable in the snapshot.", 404);
  const offset = (page - 1) * pageSize;
  if (offset >= index.rows) throw new SavedDataError("That page is outside the snapshot.", 404);
  const part = index.parts[Math.floor(offset / 1000)];
  if (!part || !/^(?:rows|nic-\d{5}|sector-(?:manufacturing|services|trading))-\d{4,}\.json\.gz$/.test(part.path)) {
    throw new SavedDataError("The snapshot index is incomplete.", 502);
  }
  const buffer = await asset(selection.path + "/" + part.path, revision);
  if (createHash("sha256").update(buffer).digest("hex") !== part.sha256) {
    throw new SavedDataError("The snapshot chunk failed its checksum.", 502);
  }
  const rows = JSON.parse(gunzipSync(buffer, { maxOutputLength: 16 * 1024 * 1024 }).toString()) as string[][];
  if (rows.length !== part.rows) throw new SavedDataError("The snapshot chunk row count did not match its catalog.", 502);
  const start = offset % 1000;
  const columns = ["EnterpriseName", "Activities", "Pincode", "RegistrationDate", "CommunicationAddress"];
  const indices = columns.map((column) => data.columns.indexOf(column));
  return {
    total: index.rows, page, pageSize, columns,
    rows: rows.slice(start, start + pageSize).map((row) => indices.map((index, position) =>
      position === 1 ? activityText(row[index]) : position === 2 ? (row[index] ?? "").replace(/^(\d{6})\.0+$/, "$1") : row[index] ?? ""
    )),
  };
}
