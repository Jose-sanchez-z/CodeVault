import { z } from "zod";
import { link, icons, type Library } from "./library";
import { bytes, openBox, seal } from "../utils/vaultCrypto.js";
const encoded = z
  .string()
  .min(4)
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
const box = z.object({ iv: encoded.length(16), ciphertext: encoded.min(24) });
const id = z.string().min(1);
const record = z.object({
  id,
  type: z.enum(["section", "account", "link"]),
  parent: z.string(),
  box,
});
export const vaultSchema = z.object({
  version: z.literal(1),
  id: z.string().uuid(),
  kdf: z.literal("PBKDF2-SHA256-100000"),
  salt: encoded.length(24).refine((v) => bytes(v).length === 16),
  wrapped: box,
  protectedLists: z.array(id),
  records: z.array(record),
  manifest: box,
});
export type Vault = z.infer<typeof vaultSchema>;
export type Entry = z.infer<typeof record>;
export const groupSchema = z.object({
  name: z.string().trim().min(1),
  icon: z.enum(icons),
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
});
export type Account = z.infer<typeof accountSchema>;
export type Group = z.infer<typeof groupSchema>;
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
