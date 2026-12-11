import { apiError, verifyLocationFilters } from "@/lib/data-gov";

export async function GET() {
  try {
    return Response.json(await verifyLocationFilters(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error, true);
  }
}
