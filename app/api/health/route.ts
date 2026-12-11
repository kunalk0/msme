import { apiError, parseQuery, readDataset } from "@/lib/data-gov";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const query = parseQuery(new URLSearchParams({ refresh: params.get("refresh") ?? "0" }));
    const dataset = await readDataset(query);
    return Response.json({ ...dataset, records: [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error, true);
  }
}
