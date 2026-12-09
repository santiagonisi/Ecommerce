import "server-only";
import { pool } from "@/db/pool";
import { sendActionEmail } from "@/lib/email";
import { createAuth } from "@/lib/auth-config";

const baseURL =
  process.env.BETTER_AUTH_URL ??
  (process.env.NODE_ENV === "development" ? "http://localhost:3000" : undefined);
const secret = process.env.BETTER_AUTH_SECRET;

if (!baseURL) {
  throw new Error("BETTER_AUTH_URL es obligatorio fuera del entorno local");
}

if (!secret || secret.length < 32) {
  throw new Error("BETTER_AUTH_SECRET debe tener al menos 32 caracteres");
}

export const auth = createAuth(pool, sendActionEmail, { baseURL, secret });
