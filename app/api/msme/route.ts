import { apiError, parseQuery, readDataset } from "@/lib/data-gov";

export async function GET(request: Request) {
  try {
    const dataset = await readDataset(parseQuery(new URL(request.url).searchParams));
    return Response.json(dataset, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
