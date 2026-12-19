export interface Box {
  iv: string;
  ciphertext: string;
}
export function base64(bytes: Uint8Array): string;
export function bytes(value: string): Uint8Array;
export function random(size: number): Uint8Array;
export function dataKey(raw: Uint8Array): Promise<CryptoKey>;
export function masterKey(
  password: string,
  salt: string,
  iterations?: number,
): Promise<CryptoKey>;
export function seal(
  key: CryptoKey,
  plain: Uint8Array,
  context: readonly string[],
): Promise<Box>;
export function openBox(
  key: CryptoKey,
  box: Box,
  context: readonly string[],
): Promise<Uint8Array>;
export function generatePassword(length: number, alphabet: string): string;
