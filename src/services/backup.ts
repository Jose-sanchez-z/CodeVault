import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { snapshot } from "../data/storage";
export async function exportLibrary() {
  const { data: db, privateData } = await snapshot();
  const data = JSON.stringify(
    privateData
      ? { format: "CodeVault", version: 2, library: db, vault: privateData }
      : db,
    null,
    2,
  );
  const path =
    "CodeVault-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
  if (Capacitor.isNativePlatform()) {
    const file = await Filesystem.writeFile({
      path,
      data,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({ title: "Respaldo de CodeVault", files: [file.uri] });
  } else {
    const url = URL.createObjectURL(
      new Blob([data], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = path;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
