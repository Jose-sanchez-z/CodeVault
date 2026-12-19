import { z } from "zod";
import { link, icons, type Library } from "./library";
import { bytes, openBox, seal } from "../utils/vaultCrypto.js";
const encoded = z
  .string()
  .min(4)
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
const box = z.object({ iv: encoded.length(16), ciphertext: encoded.min(24) });
const id = z.string().min(1);
const stamp = z.string().datetime();
export const DEFAULT_KDF_ITERATIONS = 600000;
export const kdfString = (iterations = DEFAULT_KDF_ITERATIONS) =>
  `PBKDF2-SHA256-${iterations}`;
export const kdfSchema = z
  .string()
  .regex(/^PBKDF2-SHA256-([1-9]\d{4,7})$/, "Formato KDF inválido.");
export function parseKdfIterations(kdf: string): number {
  const m = /^PBKDF2-SHA256-(\d+)$/.exec(kdf);
  if (!m) throw Error("Formato KDF inválido.");
  return Number(m[1]);
}
const record = z.object({
  id,
  type: z.enum(["section", "account", "link"]),
  parent: z.string(),
  box,
});
export const vaultSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]),
  id: z.string().uuid(),
  kdf: kdfSchema,
  salt: encoded.length(24).refine((v) => bytes(v).length === 16),
  wrapped: box,
  protectedLists: z.array(id),
  records: z.array(record),
  manifest: box,
  changedAt: stamp.optional(),
});
export type Vault = z.output<typeof vaultSchema>;
export type Entry = z.output<typeof record>;
export const groupSchema = z.object({
  name: z.string().trim().min(1),
  icon: z.enum(icons),
});
export const accountHistoryEntry = z.object({
  password: z.string(),
  changedAt: stamp,
});
export const accountFieldSchema = z.object({
  label: z.string().trim().min(1),
  value: z.string(),
  secret: z.boolean().default(false),
});
export const accountSchema = z.object({
  title: z.string().trim().min(1),
  user: z.string(),
  password: z.string().min(1),
  url: z.union([
    z.literal(""),
    z
      .string()
      .url()
      .regex(/^https?:\/\//i),
  ]),
  notes: z.string(),
  totp: z.string().default(""),
  favorite: z.boolean().default(false),
  history: z.array(accountHistoryEntry).max(5).default([]),
  fields: z.array(accountFieldSchema).default([]),
  changedAt: stamp.optional(),
});
export type Account = z.output<typeof accountSchema>;
export type AccountField = z.output<typeof accountFieldSchema>;
export type AccountHistoryEntry = z.output<typeof accountHistoryEntry>;
export type Group = z.output<typeof groupSchema>;
export function checkReferences(v: Vault, db: Library) {
  const seen = new Set<string>([
    ...db.sections.flatMap((s) => [
      s.id,
      ...s.guides.flatMap((g) => [g.id, ...g.blocks.map((b) => b.id)]),
    ]),
    ...db.lists.flatMap((l) => [l.id, ...l.links.map((i) => i.id)]),
  ]);
  const groups = new Set(
    v.records.filter((r) => r.type === "section").map((r) => r.id),
  );
  const protectedIds = new Set(v.protectedLists);
  if (
    protectedIds.size !== v.protectedLists.length ||
    v.protectedLists.some(
      (id) => !db.lists.some((l) => l.id === id && !l.links.length),
    )
  )
    throw Error("Referencia a lista protegida inválida.");
  for (const r of v.records) {
    if (
      seen.has(r.id) ||
      (r.type === "section" && r.parent !== "") ||
      (r.type === "link" && !protectedIds.has(r.parent)) ||
      (r.type === "account" && !groups.has(r.parent))
    )
      throw Error("Referencia cifrada inválida.");
    seen.add(r.id);
  }
}
const encoder = new TextEncoder(),
  decoder = new TextDecoder();
const aad = (v: Vault, r: Pick<Entry, "id" | "type" | "parent">) => [
  "CodeVault",
  v.id,
  r.type,
  r.parent,
  r.id,
];
export async function encryptRecord(
  key: CryptoKey,
  v: Vault,
  r: Omit<Entry, "box">,
  value: unknown,
): Promise<Entry> {
  const plain = encoder.encode(JSON.stringify(value));
  try {
    return { ...r, box: await seal(key, plain, aad(v, r)) };
  } finally {
    plain.fill(0);
  }
}
export async function decryptRecord(key: CryptoKey, v: Vault, r: Entry) {
  const plain = await openBox(key, r.box, aad(v, r));
  try {
    const data = JSON.parse(decoder.decode(plain));
    if (r.type === "link") {
      const item = link.parse(data);
      if (item.id !== r.id) throw Error("Identificador de enlace inválido.");
      return item;
    }
    return r.type === "section"
      ? groupSchema.parse(data)
      : accountSchema.parse(data);
  } finally {
    plain.fill(0);
  }
}
// Authenticate membership as well as individual records (including empty protected lists).
const inventory = (v: Vault) =>
  JSON.stringify([
    v.protectedLists,
    v.records.map((r) => [r.id, r.type, r.parent, r.box.iv, r.box.ciphertext]),
  ]);
export async function signInventory(v: Vault, key: CryptoKey) {
  v.manifest = await seal(key, new Uint8Array(), [
    v.id,
    "inventory",
    inventory(v),
  ]);
}
export async function verifyInventory(v: Vault, key: CryptoKey) {
  await openBox(key, v.manifest, [v.id, "inventory", inventory(v)]);
}
