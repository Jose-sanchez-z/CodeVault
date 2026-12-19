import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { snapshot } from "../data/storage";
import { prefs } from "../data/prefs";
import {
  DEFAULT_KDF_ITERATIONS,
  kdfString,
  parseKdfIterations,
} from "../data/vault";
import {
  base64,
  masterKey,
  openBox,
  random,
  seal,
  type Box,
} from "../utils/vaultCrypto.js";

const FULL_BACKUP_CONTEXT = ["CodeVault", "encrypted-backup", "v3"] as const;

async function saveFile(
  path: string,
  data: string,
  title: string,
  mime: string,
) {
  if (Capacitor.isNativePlatform()) {
    const file = await Filesystem.writeFile({
      path,
      data,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({ title, files: [file.uri] });
  } else {
    const url = URL.createObjectURL(new Blob([data], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = path;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export async function exportLibrary() {
  const { data: db, privateData } = await snapshot();
  const payload = {
    format: "CodeVault",
    version: 3,
    library: db,
    vault: privateData ?? null,
  };
  const data = JSON.stringify(payload, null, 2);
  const path =
    "CodeVault-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
  await saveFile(path, data, "Respaldo de CodeVault", "application/json");
  prefs.lastBackupAt = new Date().toISOString();
}

export async function exportEncryptedLibrary(passphrase: string) {
  if (!passphrase || passphrase.length < 8) {
    throw Error("La frase de cifrado debe tener al menos 8 caracteres.");
  }
  const { data: db, privateData } = await snapshot();
  const inner = JSON.stringify({
    library: db,
    vault: privateData ?? null,
  });
  const plain = new TextEncoder().encode(inner);
  try {
    const salt = base64(random(16));
    const key = await masterKey(passphrase, salt, DEFAULT_KDF_ITERATIONS);
    const box = await seal(key, plain, FULL_BACKUP_CONTEXT);
    const envelope = {
      format: "CodeVault",
      version: 3,
      encrypted: true,
      kdf: kdfString(DEFAULT_KDF_ITERATIONS),
      salt,
      box,
    };
    const path =
      "CodeVault-cifrado-" +
      new Date().toISOString().replace(/[:.]/g, "-") +
      ".json";
    await saveFile(
      path,
      JSON.stringify(envelope, null, 2),
      "Respaldo cifrado de CodeVault",
      "application/json",
    );
    prefs.lastBackupAt = new Date().toISOString();
  } finally {
    plain.fill(0);
  }
}

export interface EncryptedBackupEnvelope {
  format: "CodeVault";
  version: 3;
  encrypted: true;
  kdf: string;
  salt: string;
  box: Box;
}

export async function decryptFullBackup(
  envelope: EncryptedBackupEnvelope,
  passphrase: string,
): Promise<{ library: unknown; vault: unknown }> {
  const iterations = parseKdfIterations(envelope.kdf);
  const key = await masterKey(passphrase, envelope.salt, iterations);
  const plain = await openBox(key, envelope.box, FULL_BACKUP_CONTEXT);
  try {
    return JSON.parse(new TextDecoder().decode(plain));
  } finally {
    plain.fill(0);
  }
}

export { saveFile };
