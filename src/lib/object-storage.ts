import "server-only";
import { randomUUID } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const maxImageSize = 4 * 1024 * 1024;
const allowedTypes = {
  "image/jpeg": { extension: "jpg", signature: [0xff, 0xd8, 0xff] },
  "image/png": {
    extension: "png",
    signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
  "image/webp": { extension: "webp", signature: [0x52, 0x49, 0x46, 0x46] },
} as const;

type AllowedImageType = keyof typeof allowedTypes;

export class ImageValidationError extends Error {}

export class ImageSizeError extends Error {}

function isAllowedImageType(value: string): value is AllowedImageType {
  return Object.hasOwn(allowedTypes, value);
}

declare global {
  var ecommerceS3Client: S3Client | undefined;
}

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} debe estar configurado para almacenar imágenes`);
  }
  return value;
}

function getPublicBaseUrl(): URL {
  const baseUrl = new URL(requiredEnvironment("S3_PUBLIC_BASE_URL"));
  if (!["http:", "https:"].includes(baseUrl.protocol)) {
    throw new Error("S3_PUBLIC_BASE_URL debe usar HTTP o HTTPS");
  }
  if (process.env.NODE_ENV === "production" && baseUrl.protocol !== "https:") {
    throw new Error("S3_PUBLIC_BASE_URL debe usar HTTPS en producción");
  }
  if (baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
    throw new Error("S3_PUBLIC_BASE_URL no puede incluir credenciales, query ni fragmento");
  }
  return baseUrl;
}

function getS3Client(): { client: S3Client; bucket: string } {
  const region = process.env.S3_REGION || "us-east-1";
  const endpoint = process.env.S3_ENDPOINT;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

  if (Boolean(accessKeyId) !== Boolean(secretAccessKey)) {
    throw new Error("S3_ACCESS_KEY_ID y S3_SECRET_ACCESS_KEY deben configurarse juntos");
  }

  if (endpoint) {
    const endpointUrl = new URL(endpoint);
    if (!["http:", "https:"].includes(endpointUrl.protocol)) {
      throw new Error("S3_ENDPOINT debe usar HTTP o HTTPS");
    }
    if (
      endpointUrl.username ||
      endpointUrl.password ||
      endpointUrl.search ||
      endpointUrl.hash
    ) {
      throw new Error("S3_ENDPOINT no puede incluir credenciales, query ni fragmento");
    }
    if (process.env.NODE_ENV === "production" && endpointUrl.protocol !== "https:") {
      throw new Error("S3_ENDPOINT debe usar HTTPS en producción");
    }
  }

  const client =
    globalThis.ecommerceS3Client ??
    new S3Client({
      region,
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      ...(accessKeyId && secretAccessKey
        ? { credentials: { accessKeyId, secretAccessKey } }
        : {}),
    });

  if (process.env.NODE_ENV !== "production") {
    globalThis.ecommerceS3Client = client;
  }

  return { client, bucket: requiredEnvironment("S3_BUCKET") };
}

function isImageSignatureValid(type: AllowedImageType, bytes: Uint8Array): boolean {
  const signature = allowedTypes[type].signature;
  const matches = signature.every((byte, index) => bytes[index] === byte);
  if (!matches) return false;
  if (type !== "image/webp") return true;
  return String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
}

export async function uploadProductImage(
  storeId: string,
  file: File,
): Promise<{ key: string; url: string }> {
  if (!isAllowedImageType(file.type)) {
    throw new ImageValidationError("Solo se admiten imágenes JPEG, PNG o WebP.");
  }
  if (file.size < 1 || file.size > maxImageSize) {
    throw new ImageSizeError("La imagen debe pesar como máximo 4 MB.");
  }

  const type = file.type;
  const body = Buffer.from(await file.arrayBuffer());
  if (!isImageSignatureValid(type, body)) {
    throw new ImageValidationError("El contenido del archivo no coincide con su formato de imagen.");
  }

  const { client, bucket } = getS3Client();
  const key = `stores/${storeId}/products/${randomUUID()}.${allowedTypes[type].extension}`;
  const baseUrl = getPublicBaseUrl();

  if (!baseUrl.pathname.endsWith("/")) {
    baseUrl.pathname += "/";
  }

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: type,
      ContentDisposition: "inline",
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );

  return { key, url: new URL(key, baseUrl).toString() };
}

export function getProductImageUrl(key: string | null): string | null {
  if (!key) return null;
  const baseUrl = getPublicBaseUrl();
  if (!baseUrl.pathname.endsWith("/")) {
    baseUrl.pathname += "/";
  }
  return new URL(key, baseUrl).toString();
}

export { maxImageSize };
