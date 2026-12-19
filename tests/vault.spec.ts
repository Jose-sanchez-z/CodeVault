import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const master = "Trébol de prueba 47";
const secret = "Private-only-sentinel-372!";
async function navigate(page: Page, path: string) {
  await page.evaluate((p) => (location.hash = p), path);
}
async function authorize(page: Page, create = false) {
  await page.getByLabel("Contraseña maestra", { exact: true }).fill(master);
  if (create) await page.getByLabel("Confirmar contraseña").fill(master);
  await page
    .getByRole("button", {
      name: create ? "Crear bóveda" : "Desbloquear",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Bloquear", exact: true }),
  ).toBeVisible();
}
async function entries(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("CodeVault");
      request.onsuccess = () => resolve(request.result);
    });
    try {
      return await new Promise<any[]>((resolve, reject) => {
        const request = db
          .transaction("biblioteca")
          .objectStore("biblioteca")
          .getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
}
test("Cifrado por entrada, bloqueo, contraseña errónea y restauración autenticada", async ({
  page,
}) => {
  await page.goto("/#/boveda");
  await authorize(page, true);
  await page.getByRole("button", { name: "Nueva sección" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Mis secretos");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: "Mis secretos" }).click();
  await page.getByRole("button", { name: "Nueva cuenta" }).click();
  await page.getByLabel("Plataforma / Título").fill("Plataforma privada");
  await page.getByLabel("Usuario / Correo").fill("private.account@example.org");
  await page.getByText("Generador de contraseñas", { exact: true }).click();
  await page.getByRole("button", { name: "Generar contraseña" }).click();
  expect(
    (await page.getByLabel("Contraseña", { exact: true }).inputValue()).length,
  ).toBe(24);
  await page.getByLabel("Contraseña", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: "Revelar contraseña" }).click();
  await expect(page.locator("code")).toHaveText(secret);
  await page.clock.install();
  const copyButton = page.getByRole("button", { name: "Copiar contraseña" });
  await copyButton.click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(secret);
  await page.clock.fastForward(30500);
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("");
  await copyButton.click();
  await page.evaluate(() => navigator.clipboard.writeText("otra copia"));
  await page.clock.fastForward(30500);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "otra copia",
  );
  const initial = await entries(page);
  expect(JSON.stringify(initial)).not.toContain(secret);
  expect(JSON.stringify(initial)).not.toContain("Mis secretos");
  expect(JSON.stringify(initial)).not.toContain("private.account@example.org");
  expect(JSON.stringify(initial)).not.toContain(master);
  const first = initial
    .find((x) => x.wrapped)
    .records.find((x: any) => x.type === "account");
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByLabel("Usuario / Correo").fill("updated@example.org");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const second = (await entries(page))
    .find((x) => x.wrapped)
    .records.find((x: any) => x.id === first.id);
  expect(second.box.iv).not.toBe(first.box.iv);
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    delete (document as any).hidden;
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Desbloquear", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Contraseña maestra", { exact: true })
    .fill("clave-erronea");
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("No se pudo");
  await authorize(page);
  await navigate(page, "/ajustes");
  const wait = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar JSON" }).click();
  const backup = JSON.parse(
    await readFile((await (await wait).path())!, "utf8"),
  );
  expect(backup.format).toBe("CodeVault");
  expect(backup.version).toBe(3);
  expect(backup.vault.version).toBe(2);
  expect(backup.vault.kdf).toBe("PBKDF2-SHA256-600000");
  expect(JSON.stringify(backup)).not.toContain(secret);
  const tampered = structuredClone(backup);
  tampered.vault.records.pop();
  async function importBackup(content: unknown) {
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "vault.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(content)),
      });
    await page.getByLabel("Contraseña maestra del respaldo").fill(master);
    await page.getByRole("button", { name: "Importar", exact: true }).click();
  }
  await importBackup(tampered);
  await expect(page.getByRole("alert")).toContainText("verificar");
  expect((await entries(page)).find((x) => x.wrapped).records).toHaveLength(2);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("button", { name: "Limpiar datos" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Limpiar datos" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await importBackup(backup);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await navigate(page, "/boveda");
  await authorize(page);
  await page.getByRole("button", { name: "Mis secretos" }).click();
  await page.getByRole("button", { name: "Revelar contraseña" }).click();
  await expect(page.locator("code")).toHaveText(secret);
});
test("Listas v1, cifrado atómico, archivo y vuelta a pública", async ({
  page,
}) => {
  await page.goto("/#/links");
  await page.getByRole("button", { name: "Nueva lista" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Mi lista");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: "Mi lista 0 enlaces" }).click();
  await page.getByRole("button", { name: "Nuevo enlace" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Privado");
  await page
    .getByLabel("URL", { exact: true })
    .fill("https://privado.example/documento");
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const original = (await entries(page))[0];
  await navigate(page, "/links");
  await page.getByLabel("Opciones de Mi lista").click();
  await page
    .getByRole("button", { name: "Proteger con clave maestra" })
    .click();
  await authorize(page, true);
  await page
    .getByRole("button", { name: "Proteger con clave maestra" })
    .click();
  await expect(page.getByRole("link", { name: "Abrir enlace" })).toBeVisible();
  const stored = await entries(page);
  expect(JSON.stringify(stored)).not.toContain("privado.example");
  expect(stored.find((x) => x.sections).sections).toEqual(original.sections);
  await navigate(page, "/ajustes");
  const input = page.locator("input[type=file]");
  async function restoreLegacy(data: unknown) {
    await input.setInputFiles({
      name: "anterior.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await page.getByRole("button", { name: "Importar", exact: true }).click();
  }
  await restoreLegacy(original);
  await expect(page.getByRole("alert")).toContainText("mismo ID");
  await page.getByRole("button", { name: "Cancelar" }).click();
  await restoreLegacy({ ...original, lists: [] });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await navigate(page, "/links");
  await page.getByLabel("Opciones de Mi lista").click();
  await page.getByRole("button", { name: "Archivar", exact: true }).click();
  await navigate(page, "/archivados");
  await page.getByRole("button", { name: "Restaurar" }).click();
  await navigate(page, "/links");
  await page.getByRole("button", { name: "Mi lista Protegida" }).click();
  await expect(page.getByRole("link", { name: "Abrir enlace" })).toHaveCount(0);
  await authorize(page);
  await page
    .getByRole("button", { name: "Quitar protección", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(
    page.getByRole("button", { name: "Mi lista 1 enlace" }),
  ).toBeVisible();
  expect((await entries(page)).find((x) => x.sections).lists[0].links).toEqual(
    original.lists[0].links,
  );
});
