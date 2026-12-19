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
import {
  DEFAULT_KDF_ITERATIONS,
  kdfString,
  parseKdfIterations,
  signInventory,
  verifyInventory,
  type Vault,
} from "../../data/vault";
import { library, updatePair, vault } from "../../data/storage";
import { now, type Library } from "../../data/library";
import { prefs } from "../../data/prefs";
export const sessionKey = shallowRef<CryptoKey | null>(null),
  generation = ref(0);
let sessionId = "";
let idleTimer: ReturnType<typeof setTimeout> | undefined;

const screenNative = registerPlugin<{
  setSecure(args: { enabled: boolean }): Promise<void>;
}>("VaultScreen");

function setScreenSecure(enabled: boolean) {
  if (Capacitor.getPlatform() === "android") {
    screenNative.setSecure({ enabled }).catch(() => {});
  }
}

export function resetIdleTimer() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = undefined;
  if (!sessionKey.value) return;
  const mins = prefs.vaultAutoLockMinutes;
  if (mins > 0) {
    idleTimer = setTimeout(() => {
      if (sessionKey.value) lock();
    }, mins * 60_000);
  }
}

if (typeof window !== "undefined") {
  for (const evt of ["pointerdown", "keydown", "input", "scroll"]) {
    window.addEventListener(evt, resetIdleTimer, { passive: true });
  }
}

export function lock() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }
  sessionKey.value = null;
  sessionId = "";
  generation.value++;
  setScreenSecure(false);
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
  return openBox(
    await masterKey(password, v.salt, parseKdfIterations(v.kdf)),
    v.wrapped,
    wrapContext(v),
  );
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
        await masterKey(password, salt, DEFAULT_KDF_ITERATIONS),
        raw,
        wrapContext({ id }),
      );
      v = {
        version: 2,
        id,
        salt,
        kdf: kdfString(DEFAULT_KDF_ITERATIONS),
        wrapped,
        records: [],
        protectedLists: [],
        manifest: wrapped,
        changedAt: now(),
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
    // Auto-migrate KDF iterations when unlocking with master password.
    if (
      mode === "master" &&
      vault.value &&
      (v.version !== 2 ||
        parseKdfIterations(v.kdf) < DEFAULT_KDF_ITERATIONS)
    ) {
      const newSalt = base64(random(16));
      const newWrapped = await seal(
        await masterKey(password, newSalt, DEFAULT_KDF_ITERATIONS),
        raw,
        wrapContext(v),
      );
      const migratedId = v.id;
      const migratedKdf = kdfString(DEFAULT_KDF_ITERATIONS);
      guard();
      await updatePair(
        (s) => {
          if (!s.privateData || s.privateData.id !== migratedId)
            throw Error("La bóveda cambió.");
          s.privateData.version = 2;
          s.privateData.kdf = migratedKdf;
          s.privateData.salt = newSalt;
          s.privateData.wrapped = newWrapped;
          if (!s.privateData.changedAt) s.privateData.changedAt = now();
        },
        library.value.revision,
        guard,
      );
      v = vault.value!;
    }
    if (enroll) {
      await native.enroll({ id: v.id, raw: base64(raw) });
      guard();
    }
    if (vault.value?.id !== v.id) throw Error("La bóveda cambió.");
    sessionId = v.id;
    sessionKey.value = key;
    setScreenSecure(true);
    resetIdleTimer();
  } finally {
    raw?.fill(0);
  }
}

export async function changeMasterPassword(
  currentPassword: string,
  newPassword: string,
) {
  if (!newPassword || newPassword.length < 12) {
    throw Error("La nueva contraseña maestra debe tener al menos 12 caracteres.");
  }
  const guard = checkpoint();
  const v = vault.value;
  if (!v || sessionId !== v.id) throw Error("Desbloquea la bóveda primero.");
  const revision = library.value.revision;
  let raw: Uint8Array | undefined;
  try {
    raw = await readMaster(v, currentPassword);
    const key = await dataKey(raw);
    await verifyInventory(v, key);
    guard();
    const newSalt = base64(random(16));
    const newWrapped = await seal(
      await masterKey(newPassword, newSalt, DEFAULT_KDF_ITERATIONS),
      raw,
      wrapContext(v),
    );
    const changedAt = now();
    const kdf = kdfString(DEFAULT_KDF_ITERATIONS);
    const vaultId = v.id;
    guard();
    await updatePair(
      (s) => {
        if (!s.privateData || s.privateData.id !== vaultId)
          throw Error("La bóveda cambió.");
        s.privateData.version = 2;
        s.privateData.kdf = kdf;
        s.privateData.salt = newSalt;
        s.privateData.wrapped = newWrapped;
        s.privateData.changedAt = changedAt;
      },
      revision,
      guard,
    );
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
