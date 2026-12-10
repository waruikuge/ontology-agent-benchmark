export const DEMO_AUTH_COOKIE_NAME = "ontology_bench_auth";
export const DEMO_AUTH_TTL_SECONDS = 60 * 60 * 24 * 7; // 7日間有効

const encoder = new TextEncoder();

export function getConfiguredDemoPassword(): string | null {
  const pw = process.env.DEMO_PASSWORD?.trim();
  return pw ? pw : null;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function computeHmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return toHex(sig);
}

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return new Uint8Array(digest);
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function verifyDemoPassword(
  inputPassword: string,
  expectedPassword: string,
): Promise<boolean> {
  const [inputHash, expectedHash] = await Promise.all([
    sha256Bytes(inputPassword),
    sha256Bytes(expectedPassword),
  ]);
  return timingSafeEqualBytes(inputHash, expectedHash);
}

export async function createDemoAuthToken(
  expectedPassword: string,
  nowMs = Date.now(),
): Promise<string> {
  const expiresAtSec = Math.floor(nowMs / 1000) + DEMO_AUTH_TTL_SECONDS;
  const payload = `v1.${expiresAtSec}`;
  const sig = await computeHmacHex(expectedPassword, payload);
  return `${payload}.${sig}`;
}

export async function verifyDemoAuthToken(
  token: string | undefined | null,
  expectedPassword: string,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [version, expiresAtRaw, sig] = parts;
  if (version !== "v1" || !sig) return false;

  const expiresAtSec = Number(expiresAtRaw);
  if (!Number.isInteger(expiresAtSec)) return false;
  if (Math.floor(nowMs / 1000) > expiresAtSec) return false;

  const expectedSig = await computeHmacHex(
    expectedPassword,
    `${version}.${expiresAtRaw}`,
  );
  const [sigBytes, expectedBytes] = [
    encoder.encode(sig),
    encoder.encode(expectedSig),
  ];
  return timingSafeEqualBytes(sigBytes, expectedBytes);
}
