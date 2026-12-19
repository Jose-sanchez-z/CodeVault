// Ciphertext and its parameters are portable. Keys and plaintext are session-only.
const subtle = () => window.crypto.subtle;
const utf8 = new TextEncoder();
export function base64(bytes) {
  let encoded = "";
  for (let i = 0; i < bytes.length; i += 8192)
    encoded += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(encoded);
}
export const bytes = (value) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
export const random = (size) =>
  window.crypto.getRandomValues(new Uint8Array(size));
export function dataKey(raw) {
  return subtle().importKey("raw", raw, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}
export async function masterKey(password, salt, iterations = 600000) {
  if (!Number.isInteger(iterations) || iterations < 10000)
    throw new Error("Número de iteraciones KDF inválido.");
  const input = utf8.encode(password);
  try {
    const material = await subtle().importKey("raw", input, "PBKDF2", false, [
      "deriveKey",
    ]);
    return await subtle().deriveKey(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations,
        salt: bytes(salt),
      },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    input.fill(0);
  }
}
export async function seal(key, plain, context) {
  const iv = random(12);
  const encrypted = await subtle().encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: utf8.encode(JSON.stringify(context)),
      tagLength: 128,
    },
    key,
    plain,
  );
  return { iv: base64(iv), ciphertext: base64(new Uint8Array(encrypted)) };
}
export async function openBox(key, box, context) {
  return new Uint8Array(
    await subtle().decrypt(
      {
        name: "AES-GCM",
        iv: bytes(box.iv),
        additionalData: utf8.encode(JSON.stringify(context)),
        tagLength: 128,
      },
      key,
      bytes(box.ciphertext),
    ),
  );
}
export function generatePassword(length, alphabet) {
  if (
    !Number.isInteger(length) ||
    length < 12 ||
    length > 128 ||
    alphabet.length < 2 ||
    alphabet.length > 128
  )
    throw new Error("Opciones de generación inválidas.");
  const limit = 256 - (256 % alphabet.length);
  let result = "";
  while (result.length < length) {
    for (const n of random(length - result.length))
      if (n < limit) result += alphabet[n % alphabet.length];
  }
  return result;
}
