import { ref, shallowRef } from "vue";
import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  base64,
  bytes,
  random,
  masterKey,
  dataKey,
  seal,
  openBox,
} from "../../utils/vaultCrypto.js";
import { signInventory, verifyInventory, type Vault } from "../../data/vault";
import { library, updatePair, vault } from "../../data/storage";
import type { Library } from "../../data/library";
export const sessionKey = shallowRef<CryptoKey | null>(null),
  generation = ref(0);
let sessionId = "";
export function lock() {
  sessionKey.value = null;
  sessionId = "";
  generation.value++;
}
export function checkpoint() {
  const token = generation.value;
  return () => {
    if (token !== generation.value || document.hidden)
      throw Error("La sesión está bloqueada.");
  };
}
const native = registerPlugin<{
  forget(): Promise<void>;
  status(args: {
    id: string;
  }): Promise<{ available: boolean; enrolled: boolean }>;
  enroll(args: { id: string; raw: string }): Promise<void>;
  unlock(args: { id: string }): Promise<{ raw: string }>;
}>("VaultBiometrics");
export const forgetBiometrics = async () => {
  if (Capacitor.getPlatform() === "android") await native.forget();
};
export const bioStatus = async () =>
  Capacitor.getPlatform() === "android"
    ? native.status({ id: vault.value?.id || "" })
    : { available: false, enrolled: false };
const wrapContext = (v: { id: string }) => ["CodeVault", v.id, "data-key"];
export async function readMaster(v: Vault, password: string) {
  return openBox(await masterKey(password, v.salt), v.wrapped, wrapContext(v));
}
export async function authenticate(
  password: string,
  mode: "master" | "biometric",
  enroll: boolean,
) {
  const guard = checkpoint(),
    revision = library.value.revision;
  let v = vault.value,
    raw: Uint8Array | undefined;
  try {
    if (!v) {
      if (mode !== "master" || !password)
        throw Error("Define una contraseña maestra.");
      const id = crypto.randomUUID(),
        salt = base64(random(16));
      raw = random(32);
      const wrapped = await seal(
        await masterKey(password, salt),
        raw,
        wrapContext({ id }),
      );
      v = {
        version: 1,
        id,
        salt,
        kdf: "PBKDF2-SHA256-100000",
        wrapped,
        records: [],
        protectedLists: [],
        manifest: wrapped,
      };
      await signInventory(v, await dataKey(raw));
      guard();
      const created = v;
      await updatePair(
        (s) => {
          if (s.privateData) throw Error("La bóveda ya existe.");
          s.privateData = created;
        },
        revision,
        guard,
      );
    } else {
      raw =
        mode === "biometric"
          ? bytes((await native.unlock({ id: v.id })).raw)
          : await readMaster(v, password);
    }
    const key = await dataKey(raw);
    await verifyInventory(v, key);
    guard();
    if (enroll) {
      await native.enroll({ id: v.id, raw: base64(raw) });
      guard();
    }
    if (vault.value?.id !== v.id) throw Error("La bóveda cambió.");
    sessionId = v.id;
    sessionKey.value = key;
  } finally {
    raw?.fill(0);
  }
}
export async function editVault(
  edit: (v: Vault, db: Library, key: CryptoKey) => Promise<void> | void,
  revision: number,
) {
  const guard = checkpoint(),
    key = sessionKey.value;
  if (!key) throw Error("Desbloquea la bóveda.");
  await updatePair(
    async (s) => {
      const v = s.privateData;
      guard();
      if (!v || sessionId !== v.id) throw Error("Desbloquea la bóveda actual.");
      await verifyInventory(v, key);
      await edit(v, s.data, key);
      await signInventory(v, key);
    },
    revision,
    guard,
  );
}
