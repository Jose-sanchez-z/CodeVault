import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import type { Library } from "../data/library";
export async function exportLibrary(db: Library) {
  const data = JSON.stringify(db, null, 2);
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
