// Pure Web Crypto RFC 6238 TOTP (HMAC-SHA1) implementation, zero dependencies.

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export interface TotpConfig {
  secret: string;
  digits: number;
  period: number;
  algorithm: "SHA-1" | "SHA-256" | "SHA-512";
}

export function parseTotpInput(raw: string): TotpConfig {
  const input = raw.trim();
  if (!input) throw new Error("Secreto TOTP vacío.");

  if (/^otpauth:\/\//i.test(input)) {
    const url = new URL(input);
    if (url.hostname.toLowerCase() !== "totp") {
      throw new Error("Solo se admiten URI otpauth://totp/.");
    }
    const secret = (url.searchParams.get("secret") || "").replace(/[\s-]/g, "").toUpperCase();
    if (!secret) throw new Error("La URI otpauth:// no contiene secreto.");
    const digits = Number(url.searchParams.get("digits") || "6");
    const period = Number(url.searchParams.get("period") || "30");
    const algRaw = (url.searchParams.get("algorithm") || "SHA1").toUpperCase();
    const algorithm =
      algRaw === "SHA256" || algRaw === "SHA-256"
        ? "SHA-256"
        : algRaw === "SHA512" || algRaw === "SHA-512"
          ? "SHA-512"
          : "SHA-1";
    if (![6, 7, 8].includes(digits)) throw new Error("Número de dígitos inválido.");
    if (!Number.isInteger(period) || period < 10 || period > 120) {
      throw new Error("Periodo TOTP inválido.");
    }
    return { secret, digits, period, algorithm };
  }

  const secret = input.replace(/[\s-]/g, "").toUpperCase();
  return { secret, digits: 6, period: 30, algorithm: "SHA-1" };
}

export function decodeBase32(input: string): Uint8Array {
  const cleaned = input.replace(/[\s-=]/g, "").toUpperCase();
  if (!cleaned) throw new Error("Secreto base32 vacío.");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) throw new Error("Carácter base32 inválido.");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export async function generateTotp(
  raw: string,
  timestampMs = Date.now(),
): Promise<{ code: string; remaining: number; period: number }> {
  const cfg = parseTotpInput(raw);
  const keyBytes = decodeBase32(cfg.secret);
  const unixSec = Math.floor(timestampMs / 1000);
  const counter = Math.floor(unixSec / cfg.period);
  const remaining = cfg.period - (unixSec % cfg.period);

  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);

  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes as BufferSource,
    { name: "HMAC", hash: cfg.algorithm },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, counterBuf));
  const offset = sig[sig.length - 1] & 0x0f;
  const binary =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  const mod = 10 ** cfg.digits;
  const code = String(binary % mod).padStart(cfg.digits, "0");

  return { code, remaining, period: cfg.period };
}

export function isValidTotp(raw: string): boolean {
  if (!raw.trim()) return true;
  try {
    const cfg = parseTotpInput(raw);
    decodeBase32(cfg.secret);
    return true;
  } catch {
    return false;
  }
}
