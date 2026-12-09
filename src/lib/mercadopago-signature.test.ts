import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { isValidMercadoPagoSignature } from "@/lib/mercadopago-signature";

test("validates the signed Mercado Pago webhook manifest", () => {
  const secret = "test-webhook-secret";
  const requestId = "request-123";
  const timestamp = "1700000000";
  const dataId = "ABC123";
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${timestamp};`;
  const signature = createHmac("sha256", secret).update(manifest).digest("hex");

  assert.equal(
    isValidMercadoPagoSignature(
      `ts=${timestamp},v1=${signature}`,
      requestId,
      dataId,
      secret,
    ),
    true,
  );
  assert.equal(
    isValidMercadoPagoSignature(
      `ts=${timestamp},v1=${signature}`,
      "different-request",
      dataId,
      secret,
    ),
    false,
  );
});
