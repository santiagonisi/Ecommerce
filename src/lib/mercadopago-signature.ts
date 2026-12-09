import { createHmac, timingSafeEqual } from "node:crypto";

export function isValidMercadoPagoSignature(
  signatureHeader: string | null,
  requestId: string | null,
  dataId: string | null,
  secret: string,
): boolean {
  if (!signatureHeader || !requestId || !dataId) return false;

  const parts = new Map(
    signatureHeader.split(",").map((part) => {
      const [key, ...valueParts] = part.trim().split("=");
      return [key, valueParts.join("=")];
    }),
  );
  const timestamp = parts.get("ts");
  const signature = parts.get("v1");
  if (!timestamp || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;

  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${timestamp};`;
  const expected = createHmac("sha256", secret).update(manifest).digest();
  const provided = Buffer.from(signature, "hex");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
