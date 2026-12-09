import { connection } from "next/server";
import { pool } from "@/db/pool";

export async function GET() {
  await connection();
  try {
    await pool.query("SELECT 1");
    return Response.json({ status: "ok" });
  } catch (error) {
    console.error(
      "La comprobación de base de datos no está disponible.",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
