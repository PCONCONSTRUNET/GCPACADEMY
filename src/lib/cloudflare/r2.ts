import crypto from "node:crypto";
import { getCloudflareConfig, isCloudflareR2Configured } from "@/lib/cloudflare/config";

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/**
 * Faz upload de um objeto para o Cloudflare R2 via S3 API assinada (AWS SigV4).
 * Retorna a URL pública ou null se R2 não estiver configurado ou falhar.
 */
export async function uploadToCloudflareR2(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<{ url: string } | null> {
  if (!isCloudflareR2Configured()) return null;

  const { accountId, r2Bucket, r2PublicUrl, r2AccessKeyId, r2SecretAccessKey } =
    getCloudflareConfig();

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const cleanKey = params.key.replace(/^\/+/, "");
  const canonicalUri = `/${r2Bucket}/${cleanKey
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/")}`;
  const endpoint = `https://${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";

  const payloadHash = sha256Hex(params.body);
  const canonicalHeaders =
    `content-type:${params.contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${r2SecretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${r2AccessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  try {
    const res = await fetch(endpoint, {
      method: "PUT",
      headers: {
        "Content-Type": params.contentType,
        "x-amz-content-sha256": payloadHash,
        "x-amz-date": amzDate,
        Authorization: authorization,
      },
      body: new Uint8Array(params.body),
    });

    if (!res.ok) return null;
    return { url: `${r2PublicUrl}/${cleanKey}` };
  } catch {
    return null;
  }
}
