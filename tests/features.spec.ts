import { test, expect, type Page } from "@playwright/test";

async function createSection(page: Page, name: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Nueva sección" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: new RegExp("^" + name + " 0 guías") }).click();
}

test("La paleta global (Ctrl+K) copia el snippet de una guía", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Biblioteca de código" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog
    .getByLabel("Buscar en la paleta global")
    .fill("Consultas con INNER JOIN");
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain("FROM usuarios");
  expect(clip).toContain("INNER JOIN pedidos");
});

test("Variables con valor por defecto y lista desplegable", async ({
  page,
}) => {
  await createSection(page, "Vars");
  await page.getByRole("button", { name: "Nueva guía" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Variables");
  await page
    .getByLabel("Código", { exact: true })
    .fill("echo {{saludo:hola}} {{lenguaje|es|en}} {{saludo}}");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: /^Variables/ }).first().click();
  await expect(page.getByLabel("saludo")).toHaveValue("hola");
  await expect(page.getByLabel("lenguaje")).toHaveValue("es");
  await page.getByRole("button", { name: "Copiar", exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "echo hola es hola",
  );
  await page.getByLabel("lenguaje").selectOption("en");
  await page.getByRole("button", { name: "Copiar", exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "echo hola en hola",
  );
});

test("El tema de Shiki elegido en Ajustes se aplica al bloque de código", async ({
  page,
}) => {
  await page.goto("/#/ajustes");
  await page.getByLabel("Tema de resaltado").selectOption("monokai");
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("codevault.prefs.codeTheme")),
    )
    .toBe('"monokai"');

  await page.evaluate(() => (location.hash = "/codigos"));
  await page.getByRole("button", { name: /^SQL/ }).click();
  await page.getByRole("button", { name: /^Consultas con INNER JOIN/ }).click();
  const frame = page.locator(".vscode-frame").first();
  await expect(frame).toHaveAttribute("data-theme", "monokai");
  await expect
    .poll(() =>
      frame.evaluate((el) => getComputedStyle(el).backgroundColor),
    )
    .toBe("rgb(39, 40, 34)");
  await expect(frame.locator(".editor-code")).toContainText("SELECT");
});

test("Historial de versiones de una guía permite restaurar con confirmación", async ({
  page,
}) => {
  await createSection(page, "Hist");
  await page.getByRole("button", { name: "Nueva guía" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Original");
  await page
    .getByLabel("Código", { exact: true })
    .fill("echo uno");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: /^Original/ }).first().click();

  await page.getByRole("button", { name: "Editar guía" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Editada");
  await page
    .getByLabel("Código", { exact: true })
    .fill("echo dos");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("heading", { name: "Editada" })).toBeVisible();

  await page.getByRole("button", { name: /Historial \(1\)/ }).click();
  const history = page.getByRole("dialog");
  await history.getByRole("button", { name: "Restaurar" }).click();
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "Restaurar" })
    .click();
  await expect(page.getByRole("heading", { name: "Original" })).toBeVisible();
  await expect(page.locator(".editor-code").first()).toContainText("echo uno");
});
