import { apiError, verifyActivityFilter } from "@/lib/data-gov";

export async function GET() {
  try {
    return Response.json(await verifyActivityFilter(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error, true);
  }
}
