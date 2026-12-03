import { ref } from "vue";
import { Capacitor, registerPlugin } from "@capacitor/core";
const android = Capacitor.getPlatform() === "android";
const native = registerPlugin<{
  copy(args: { text: string }): Promise<void>;
  finish(): Promise<{ state: string }>;
}>("VaultClipboard");
export const seconds = ref(0),
  clipboardStatus = ref("");
type Task = { expires: number; web?: { key: CryptoKey; tag: ArrayBuffer } };
let pending: Task | undefined;
let interval: ReturnType<typeof setInterval> | undefined,
  checking = false;
const encode = (s: string) => new TextEncoder().encode(s);
async function tick() {
  const task = pending;
  if (!task) return;
  seconds.value = Math.max(0, Math.ceil((task.expires - Date.now()) / 1000));
  if (seconds.value || checking || document.hidden || !document.hasFocus())
    return;
  checking = true;
  try {
    if (!task.web) {
      const { state } = await native.finish();
      if (task === pending && state !== "pending") {
        pending = undefined;
        clipboardStatus.value =
          state === "cleared"
            ? "Portapapeles limpiado."
            : "El portapapeles cambió.";
      }
      return;
    }
    const value = await navigator.clipboard.readText();
    const matches = await crypto.subtle.verify(
      "HMAC",
      task.web.key,
      task.web.tag,
      encode(value),
    );
    if (task !== pending) return;
    if (matches) await navigator.clipboard.writeText("");
    if (task === pending) {
      pending = undefined;
      clipboardStatus.value = matches
        ? "Portapapeles limpiado."
        : "El portapapeles cambió.";
    }
  } catch {
    clipboardStatus.value =
      "Limpieza pendiente. Requiere acceso al portapapeles.";
  } finally {
    checking = false;
    if (!seconds.value && (!android || !pending)) {
      clearInterval(interval);
      interval = undefined;
    }
  }
}
window.addEventListener("focus", tick);
document.addEventListener("visibilitychange", tick);
export async function copySecret(value: string) {
  if (android) {
    await native.copy({ text: value });
    pending = { expires: Date.now() + 30000 };
  } else {
    const key = await crypto.subtle.generateKey(
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
    const tag = await crypto.subtle.sign("HMAC", key, encode(value));
    await navigator.clipboard.writeText(value);
    pending = { web: { key, tag }, expires: Date.now() + 30000 };
  }
  seconds.value = 30;
  clipboardStatus.value = "";
  clearInterval(interval);
  interval = setInterval(tick, 500);
}
