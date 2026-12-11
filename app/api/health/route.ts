import { connection } from "next/server";
import { checkHealth } from "@/lib/health";

// Открытый адрес для мониторинга и для вас: 200, если всё работает, 503, если нет.
export async function GET() {
  // Каждый раз настоящая проверка, а не заранее собранный ответ.
  await connection();
  const { body, httpStatus } = await checkHealth();
  return Response.json(body, { status: httpStatus, headers: { "Cache-Control": "no-store" } });
}
