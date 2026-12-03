import { db } from "@/server/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return new Response("unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
