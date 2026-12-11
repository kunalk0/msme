import { requireSavedAccess } from "@/lib/saved-auth";
import { readSavedCatalog, readSavedPage, SavedDataError } from "@/lib/saved-data";

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

export async function GET(request: Request) {
  const denied = requireSavedAccess(request);
  if (denied) return denied;
  try {
    const params = new URL(request.url).searchParams;
    const page = params.get("page");
    const activity = params.get("activity") ?? "";
    const district = params.get("district") ?? "";
    if ((district && !/^[a-z0-9-]{1,80}$/.test(district)) || [...params].some(([name]) => !["page", "activity", "district"].includes(name) || params.getAll(name).length > 1) ||
        (page !== null && !/^[1-9]\d{0,6}$/.test(page)) || (activity && !/^\d{5}$/.test(activity)) || (activity && page === null)) {
      throw new SavedDataError("Choose a valid page and activity.", 400);
    }
    const data = page === null ? await readSavedCatalog(district) : await readSavedPage(Number(page), activity, district);
    return Response.json(data, { headers });
  } catch (error) {
    const known = error instanceof SavedDataError ? error : new SavedDataError("The private snapshot is temporarily unavailable.", 502);
    return Response.json({ error: known.message }, { status: known.status, headers });
  }
}
