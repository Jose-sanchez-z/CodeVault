import { test, expect } from "@playwright/test";

const master = "Clave Antigua Segura 99";
const oldPassword = "Old-Vault-Password-123!";

test("Migración de biblioteca v1 y bóveda v1 (KDF 100000 -> 600000) desde respaldo v2", async ({
  page,
}) => {
  await page.goto("/#/ajustes");

  // Build an authentic legacy v1 library + v1 vault (PBKDF2-SHA256-100000) in envelope v2.
  const legacyBackup = await page.evaluate(
    async ({ master, oldPassword }) => {
      const utf8 = new TextEncoder();
      const b64 = (bytes: Uint8Array) =>
        btoa(String.fromCharCode(...bytes));
      const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
      const seal = async (
        key: CryptoKey,
        plain: Uint8Array,
        context: string[],
      ) => {
        const iv = rand(12);
        const ct = await crypto.subtle.encrypt(
          {
            name: "AES-GCM",
            iv,
            additionalData: utf8.encode(JSON.stringify(context)),
            tagLength: 128,
          },
          key,
          plain,
        );
        return { iv: b64(iv), ciphertext: b64(new Uint8Array(ct)) };
      };

      const now = new Date().toISOString();
      const lib = {
        version: 1,
        revision: 3,
        sections: [
          {
            id: "sec-legacy",
            name: "Legacy Git",
            color: "menta",
            icon: "git",
            createdAt: now,
            updatedAt: now,
            archivedAt: null,
            guides: [
              {
                id: "guide-legacy",
                title: "Estado rápido",
                description: "Muestra el estado actual",
                updatedAt: now,
                blocks: [
                  {
                    id: "blk-legacy",
                    language: "bash",
                    description: "Ver cambios",
                    code: "git status -s",
                  },
                ],
              },
            ],
          },
        ],
        lists: [
          {
            id: "list-legacy",
            name: "Docs viejos",
            color: "ámbar",
            icon: "link",
            createdAt: now,
            updatedAt: now,
            archivedAt: null,
            links: [
              {
                id: "link-legacy",
                title: "MDN",
                note: "Referencia",
                url: "https://developer.mozilla.org/",
                showFavicon: false,
              },
            ],
          },
        ],
      };

      const vaultId = crypto.randomUUID();
      const salt = rand(16);
      const saltB64 = b64(salt);
      const raw = rand(32);

      const mat = await crypto.subtle.importKey(
        "raw",
        utf8.encode(master),
        "PBKDF2",
        false,
        ["deriveKey"],
      );
      const mKey = await crypto.subtle.deriveKey(
        {
          name: "PBKDF2",
          hash: "SHA-256",
          iterations: 100000,
          salt,
        },
        mat,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
      const dKey = await crypto.subtle.importKey(
        "raw",
        raw,
        { name: "AES-GCM" },
        false,
        ["encrypt", "decrypt"],
      );

      const wrapped = await seal(mKey, raw, ["CodeVault", vaultId, "data-key"]);
      const secRec = {
        id: "vsec-1",
        type: "section",
        parent: "",
        box: await seal(
          dKey,
          utf8.encode(JSON.stringify({ name: "Cuentas viejas", icon: "code" })),
          ["CodeVault", vaultId, "section", "", "vsec-1"],
        ),
      };
      const accRec = {
        id: "vacc-1",
        type: "account",
        parent: "vsec-1",
        box: await seal(
          dKey,
          utf8.encode(
            JSON.stringify({
              title: "Cuenta Legacy",
              user: "old@example.com",
              password: oldPassword,
              url: "https://old.example.com",
              notes: "Sin campos v2",
            }),
          ),
          ["CodeVault", vaultId, "account", "vsec-1", "vacc-1"],
        ),
      };
      const records = [secRec, accRec];
      const inventory = JSON.stringify([
        [],
        records.map((r) => [
          r.id,
          r.type,
          r.parent,
          r.box.iv,
          r.box.ciphertext,
        ]),
      ]);
      const manifest = await seal(dKey, new Uint8Array(), [
        vaultId,
        "inventory",
        inventory,
      ]);

      return {
        format: "CodeVault",
        version: 2,
        library: lib,
        vault: {
          version: 1,
          id: vaultId,
          kdf: "PBKDF2-SHA256-100000",
          salt: saltB64,
          wrapped,
          protectedLists: [],
          records,
          manifest,
        },
      };
    },
    { master, oldPassword },
  );

  // Import envelope v2 backup
  await page.locator("input[type=file]").setInputFiles({
    name: "legacy-v2.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(legacyBackup)),
  });
  await page.getByLabel("Contraseña maestra del respaldo").fill(master);
  await page.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Verify library was migrated to v2 in IndexedDB and preserved guide & link
  const storedBeforeUnlock = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open("CodeVault");
      req.onsuccess = () => resolve(req.result);
    });
    try {
      return await new Promise<any[]>((resolve) => {
        const req = db.transaction("biblioteca").objectStore("biblioteca").getAll();
        req.onsuccess = () => resolve(req.result);
      });
    } finally {
      db.close();
    }
  });
  const storedLib = storedBeforeUnlock.find((x) => x.sections);
  const storedVaultBefore = storedBeforeUnlock.find((x) => x.wrapped);
  expect(storedLib.version).toBe(2);
  expect(storedLib.sections[0].guides[0].tags).toEqual([]);
  expect(storedLib.sections[0].guides[0].favorite).toBe(false);
  expect(storedLib.sections[0].guides[0].history).toEqual([]);
  expect(storedLib.sections[0].guides[0].blocks[0].kind).toBe("code");
  expect(storedVaultBefore.version).toBe(1);
  expect(storedVaultBefore.kdf).toBe("PBKDF2-SHA256-100000");

  // Unlock vault -> triggers automatic KDF upgrade to 600000 and version 2
  await page.evaluate(() => (location.hash = "/boveda"));
  await page.getByLabel("Contraseña maestra", { exact: true }).fill(master);
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Bloquear", exact: true }),
  ).toBeVisible();

  const storedAfterUnlock = await page.evaluate(async () => {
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
  expect(storedAfterUnlock.version).toBe(2);
  expect(storedAfterUnlock.kdf).toBe("PBKDF2-SHA256-600000");
  // Encrypted records were NOT rewritten
  expect(storedAfterUnlock.records).toEqual(storedVaultBefore.records);

  // Old account still decrypts cleanly
  await page.getByRole("button", { name: "Cuentas viejas" }).click();
  await page.getByRole("button", { name: "Revelar contraseña" }).click();
  await expect(page.locator("code")).toHaveText(oldPassword);

  // Navigate to Codes and verify legacy guide opens
  await page.evaluate(() => (location.hash = "/codigos"));
  await page.getByRole("button", { name: /^Legacy Git/ }).click();
  await page.getByRole("button", { name: /^Estado rápido/ }).click();
  await expect(page.getByRole("heading", { name: "Estado rápido" })).toBeVisible();
});

test("Importar JSON público plano v1 sin envoltorio", async ({ page }) => {
  await page.goto("/#/ajustes");
  const now = new Date().toISOString();
  const plainV1 = {
    version: 1,
    revision: 1,
    sections: [
      {
        id: "s-plain-1",
        name: "Plano V1",
        color: "azul",
        icon: "database",
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        guides: [
          {
            id: "g-plain-1",
            title: "Consulta básica",
            description: "",
            updatedAt: now,
            blocks: [
              {
                id: "b-plain-1",
                language: "sql",
                description: "",
                code: "SELECT 1;",
              },
            ],
          },
        ],
      },
    ],
    lists: [],
  };
  await page.locator("input[type=file]").setInputFiles({
    name: "plain-v1.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(plainV1)),
  });
  await page.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => (location.hash = "/codigos"));
  await expect(page.getByRole("button", { name: /^Plano V1/ })).toBeVisible();
});
