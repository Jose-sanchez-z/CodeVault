import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
async function navigate(page: Page, name: string) {
  await page.locator(".context").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name, exact: true })
    .click();
}
test("Una guía multibloque se conserva sin conexión y al archivar", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Biblioteca de código" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nueva sección" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Shell");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: "Shell 0 guías" }).click();
  await page.getByRole("button", { name: "Nueva guía" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Mi guía");
  await page
    .getByLabel("Código", { exact: true })
    .fill("echo {{rama}} {{rama}}");
  await page
    .getByRole("button", { name: "Añadir otro bloque de código" })
    .click();
  await page.getByLabel("Código", { exact: true }).nth(1).fill("pwd");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: /Mi guía/ }).click();
  await page.getByLabel("rama").fill("feature/login");
  await page
    .getByRole("button", { name: "Copiar", exact: true })
    .first()
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "echo feature/login feature/login",
  );
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Mi guía" })).toBeVisible();
  await expect(page.getByLabel("rama")).toHaveValue("feature/login");
  await page.getByRole("button", { name: "Shell", exact: true }).click();
  await page.locator(".back").click();
  await page.getByLabel("Buscar en códigos").fill("pwd");
  await expect(page.getByRole("button", { name: /Mi guía/ })).toBeVisible();
  await page.getByRole("button", { name: "Limpiar búsqueda" }).click();
  await page.getByLabel("Opciones de Shell").click();
  await page.getByRole("button", { name: "Archivar", exact: true }).click();
  await expect(page.getByRole("button", { name: /Mi guía/ })).toHaveCount(0);
  await navigate(page, "Archivados");
  await page.getByRole("button", { name: "Restaurar" }).click();
  await navigate(page, "Códigos");
  await expect(page.getByRole("button", { name: /Mi guía/ })).toBeVisible();
});
test("Links, favicon individual, exportación y recuperación en móvil", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await navigate(page, "Links");
  await page.getByRole("button", { name: "Nueva lista" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Docs");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: "Docs 0 enlaces" }).click();
  await page.getByRole("button", { name: "Nuevo enlace" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Vue");
  await page.getByLabel("URL", { exact: true }).fill("https://vuejs.org/");
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(
    page.getByRole("link", { name: "Abrir enlace" }),
  ).toHaveAttribute("href", "https://vuejs.org/");
  await expect(page.locator(".linkcard img")).toHaveCount(0);
  await page.getByRole("button", { name: "Editar enlace" }).click();
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.locator(".back").click();
  await page.getByLabel("Opciones de Docs").click();
  await page.getByRole("button", { name: "Archivar", exact: true }).click();
  await navigate(page, "Respaldo y ajustes");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar JSON" }).click();
  const file = await (await download).path();
  const backup = await readFile(file!);
  const parsedBackup = JSON.parse(backup.toString());
  expect(parsedBackup.format).toBe("CodeVault");
  expect(parsedBackup.version).toBe(3);
  expect(parsedBackup.library.version).toBe(2);
  expect(parsedBackup.library.lists[0].archivedAt).toBeTruthy();
  await page.getByRole("button", { name: "Limpiar datos" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Limpiar datos" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator("input[type=file]").setInputFiles({
    name: "respaldo.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Importar", exact: true })
    .click();
  await page.locator("input[type=file]").setInputFiles({
    name: "error.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.getByRole("status")).toContainText("Respaldo inválido");
  await navigate(page, "Archivados");
  await page.getByRole("button", { name: "Restaurar" }).click();
  await navigate(page, "Links");
  await expect(
    page.getByRole("button", { name: "Docs 1 enlace" }),
  ).toBeVisible();
});

test("Una edición antigua en otra pestaña conserva los cambios más recientes", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const other = await context.newPage();
  await other.goto("/");
  for (const tab of [page, other]) {
    await tab.getByLabel("Opciones de Git").click();
    await tab.getByRole("button", { name: "Editar", exact: true }).click();
  }
  await page.getByLabel("Nombre", { exact: true }).fill("Control de versiones");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await other.getByLabel("Nombre", { exact: true }).fill("Edición antigua");
  await other.getByRole("button", { name: "Guardar" }).click();
  await expect(other.getByRole("alert")).toContainText("La biblioteca cambió");
  await other.getByRole("button", { name: "Cancelar" }).click();
  await expect(
    other.getByRole("button", { name: "Control de versiones 1 guía" }),
  ).toBeVisible();
});
