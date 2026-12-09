import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { consumeMercadoPagoOAuthState } from "@/db/mercadopago";
import { pool } from "@/db/pool";
import { exchangeMercadoPagoCode, saveMercadoPagoTokens } from "@/lib/mercadopago";
import { getStoreForUser } from "@/db/stores";

function redirectToStore(slug: string, outcome: string): NextResponse {
  const url = new URL(
    `/dashboard/stores/${encodeURIComponent(slug)}?mercadopago=${outcome}`,
    process.env.BETTER_AUTH_URL,
  );
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const stateValue = request.nextUrl.searchParams.get("state");
  if (!stateValue) {
    return NextResponse.redirect(new URL("/dashboard", process.env.BETTER_AUTH_URL));
  }

  const stateHash = createHash("sha256").update(stateValue).digest("hex");
  const state = await consumeMercadoPagoOAuthState(pool, stateHash);
  if (!state) {
    return NextResponse.redirect(new URL("/dashboard", process.env.BETTER_AUTH_URL));
  }

  if (request.nextUrl.searchParams.has("error")) {
    return redirectToStore(state.storeSlug, "cancelled");
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    return redirectToStore(state.storeSlug, "error");
  }

  try {
    const store = await getStoreForUser(pool, state.userId, state.storeSlug);
    if (!store || store.role !== "owner") {
      return redirectToStore(state.storeSlug, "error");
    }

    const tokens = await exchangeMercadoPagoCode(code, state.codeVerifier);
    const saved = await saveMercadoPagoTokens(pool, state.storeId, tokens);
    if (!saved) return redirectToStore(state.storeSlug, "account-locked");
    return redirectToStore(state.storeSlug, "connected");
  } catch (error) {
    console.error(
      "No se pudo completar OAuth de Mercado Pago.",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return redirectToStore(state.storeSlug, "error");
  }
}
