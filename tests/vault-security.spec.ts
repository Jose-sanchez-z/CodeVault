import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { generateTotp } from "../src/utils/totp";

const master1 = "Clave Maestra Uno 123!";
const master2 = "Clave Maestra Dos 456!";
const pwInitial = "Super-Secret-PW-111!";
const pwUpdated = "Super-Secret-PW-222!";
const totpSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // RFC 6238 ASCII "12345678901234567890"

test("TOTP cumple con los vectores de prueba SHA-1 del RFC 6238", async () => {
  // RFC 6238 Appendix B (8-digit SHA-1 test vectors, period=30)
  const vectors: [number, string][] = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ];
  for (const [unixSec, expected8] of vectors) {
    const uri = `otpauth://totp/Test:user?secret=${totpSecret}&digits=8&period=30&algorithm=SHA1`;
    const res = await generateTotp(uri, unixSec * 1000);
    expect(res.code).toBe(expected8);
    // Standard 6-digit secret matches the last 6 digits of RFC vector
    const res6 = await generateTotp(totpSecret, unixSec * 1000);
    expect(res6.code).toBe(expected8.slice(-6));
  }
});

test("Cambio de contraseña maestra, historial, TOTP, buscador y respaldo sin texto plano", async ({
  page,
}) => {
  await page.goto("/#/boveda");
  await page.getByLabel("Contraseña maestra", { exact: true }).fill(master1);
  await page.getByLabel("Confirmar contraseña").fill(master1);
  await page.getByRole("button", { name: "Crear bóveda", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Bloquear", exact: true }),
  ).toBeVisible();

  // Create section and account with TOTP + custom secret field
  await page.getByRole("button", { name: "Nueva sección" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Trabajo");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: "Trabajo" }).click();
  await page.getByRole("button", { name: "Nueva cuenta" }).click();
  await page.getByLabel("Plataforma / Título").fill("GitLab Corporativo");
  await page.getByLabel("Usuario / Correo").fill("dev@empresa.example");
  await page.getByLabel("Contraseña", { exact: true }).fill(pwInitial);
  await page.getByLabel(/Secreto TOTP/).fill(totpSecret);
  await page.getByLabel("URL opcional").fill("https://gitlab.empresa.example");
  await page.getByRole("button", { name: "Añadir campo" }).click();
  await page.getByPlaceholder("Etiqueta").fill("PIN");
  await page.getByPlaceholder("Valor").fill("998877");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // TOTP badge visible with 6 digits
  await expect(page.locator(".totp-code")).toHaveText(/^\d{3} \d{3}$/);

  // Edit password -> old password moves to history
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByLabel("Contraseña", { exact: true }).fill(pwUpdated);
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByText(/Historial de contraseñas/).click();
  await page.getByRole("button", { name: "Revelar anterior" }).click();
  await expect(page.locator(".history-row code")).toHaveText(pwInitial);

  // Search finds by title/user/url, NEVER by password
  const vaultSearch = page.getByLabel("Buscar en la bóveda");
  await vaultSearch.fill(pwUpdated);
  await expect(page.getByText("GitLab Corporativo")).toHaveCount(0);
  await vaultSearch.fill("empresa.example");
  await expect(page.getByText("GitLab Corporativo")).toBeVisible();
  await page.getByLabel("Limpiar búsqueda de bóveda").click();

  // Capture encrypted records before master password change
  const beforeChange = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open("CodeVault");
      req.onsuccess = () => resolve(req.result);
    });
    try {
      return await new Promise<any>((resolve) => {
        const req = db
          .transaction("biblioteca")
          .objectStore("biblioteca")
          .get("vault:v1");
        req.onsuccess = () => resolve(req.result);
      });
    } finally {
      db.close();
    }
  });

  // Change master password
  await page.getByRole("button", { name: "Seguridad", exact: true }).click();
  await page.getByLabel("Contraseña actual").fill(master1);
  await page.getByLabel("Nueva contraseña maestra").fill(master2);
  await page.getByLabel("Confirmar nueva contraseña").fill(master2);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cambiar contraseña" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const afterChange = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open("CodeVault");
      req.onsuccess = () => resolve(req.result);
    });
    try {
      return await new Promise<any>((resolve) => {
        const req = db
          .transaction("biblioteca")
          .objectStore("biblioteca")
          .get("vault:v1");
        req.onsuccess = () => resolve(req.result);
      });
    } finally {
      db.close();
    }
  });
  expect(afterChange.version).toBe(2);
  expect(afterChange.kdf).toBe("PBKDF2-SHA256-600000");
  expect(afterChange.changedAt).toBeTruthy();
  expect(afterChange.salt).not.toBe(beforeChange.salt);
  // Records were NOT re-encrypted
  expect(afterChange.records).toEqual(beforeChange.records);

  // Lock, confirm old master fails, new master unlocks
  await page.getByRole("button", { name: "Bloquear", exact: true }).click();
  await page.getByLabel("Contraseña maestra", { exact: true }).fill(master1);
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("No se pudo");
  await page.getByLabel("Contraseña maestra", { exact: true }).fill(master2);
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Bloquear", exact: true }),
  ).toBeVisible();

  // Export JSON and verify NO plaintext passwords or TOTP secrets
  await page.evaluate(() => (location.hash = "/ajustes"));
  const wait = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar JSON" }).click();
  const backupText = await readFile((await (await wait).path())!, "utf8");
  expect(backupText).not.toContain(pwInitial);
  expect(backupText).not.toContain(pwUpdated);
  expect(backupText).not.toContain(totpSecret);
  expect(backupText).not.toContain("998877");
  expect(backupText).not.toContain(master1);
  expect(backupText).not.toContain(master2);
});
