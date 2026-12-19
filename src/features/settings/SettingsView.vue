<script setup lang="ts">
import { shallowRef, ref, watch, computed } from "vue";
import {
  Download,
  Upload,
  Trash2,
  LockKeyhole,
  Bookmark,
  Package,
  AlertTriangle,
} from "lucide-vue-next";
import {
  collection,
  now,
  schema,
  uid,
  type Library,
} from "../../data/library";
import {
  checkReferences,
  vaultSchema,
  verifyInventory,
  decryptRecord,
  type Vault,
} from "../../data/vault";
import { library, vault, updatePair, change } from "../../data/storage";
import {
  AUTO_LOCK_OPTIONS,
  CODE_FONTS,
  CODE_THEMES,
  prefs,
} from "../../data/prefs";
import { dataKey } from "../../utils/vaultCrypto.js";
import {
  checkpoint,
  readMaster,
  forgetBiometrics,
  generation,
} from "../vault/session";
import {
  decryptFullBackup,
  exportEncryptedLibrary,
  exportLibrary,
  type EncryptedBackupEnvelope,
} from "../../services/backup";
import {
  parseBookmarksHtml,
  type ParsedBookmark,
} from "../../utils/bookmarks";
import { highlightCode, plainLines, type HighlightResult } from "../../services/highlighter";
import Overlay from "../../components/ui/Overlay.vue";
import StarterPacksModal from "../study/StarterPacksModal.vue";

const emit = defineEmits<{ notice: [msg: string] }>();

const file = ref<HTMLInputElement>(),
  password = ref(""),
  error = ref(""),
  busy = ref(false);

const showEncryptedExport = ref(false);
const exportPhrase = ref("");
const exportPhraseRepeat = ref("");
const exportError = ref("");

const showPacks = ref(false);

const bookmarkPreview = ref<{ name: string; items: ParsedBookmark[] }>();

type Action =
  | { kind: "import"; data: Library; encrypted: Vault | null }
  | { kind: "import-encrypted"; envelope: EncryptedBackupEnvelope }
  | { kind: "clear" };

const action = shallowRef<Action>(),
  revision = ref(0);

// Live Shiki theme preview
const PREVIEW_SAMPLE = `// Vista previa del tema\nfunction greet(name: string) {\n  return \`Hola, \${name}!\`;\n}`;
const previewResult = ref<HighlightResult>(
  plainLines(PREVIEW_SAMPLE, prefs.codeTheme),
);
watch(
  () => prefs.codeTheme,
  async (theme) => {
    previewResult.value = await highlightCode(PREVIEW_SAMPLE, "typescript", theme);
  },
  { immediate: true },
);

const lastBackupText = computed(() => {
  if (!prefs.lastBackupAt) return "Nunca";
  try {
    return new Date(prefs.lastBackupAt).toLocaleString("es");
  } catch {
    return prefs.lastBackupAt;
  }
});

const backupStale = computed(() => {
  if (!prefs.lastBackupAt) return true;
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  return Date.now() - new Date(prefs.lastBackupAt).getTime() > sevenDaysMs;
});

function close() {
  action.value = undefined;
  password.value = "";
  error.value = "";
}
watch(generation, close, { flush: "sync" });

function ask(operation: Action) {
  close();
  revision.value = library.value.revision;
  action.value = operation;
}

async function read() {
  const input = file.value?.files?.[0];
  if (!input) return;
  // Let any in-flight import/operation settle first so its success notice
  // cannot overwrite the result of this file selection.
  while (busy.value) await new Promise((resolve) => setTimeout(resolve, 20));
  const guard = checkpoint();
  try {
    const json = JSON.parse(await input.text());
    guard();
    if (json.format === "CodeVault" && json.encrypted === true) {
      if (json.version !== 3 || !json.kdf || !json.salt || !json.box) {
        throw Error();
      }
      ask({
        kind: "import-encrypted",
        envelope: json as EncryptedBackupEnvelope,
      });
    } else if (json.format === "CodeVault") {
      if (json.version !== 2 && json.version !== 3) throw Error();
      const data = schema.parse(json.library);
      const encrypted = json.vault ? vaultSchema.parse(json.vault) : null;
      if (encrypted) checkReferences(encrypted, data);
      ask({ kind: "import", data, encrypted });
    } else {
      ask({ kind: "import", data: schema.parse(json), encrypted: null });
    }
  } catch {
    emit("notice", "Respaldo inválido. Revisa el formato y la versión.");
  } finally {
    if (file.value) file.value.value = "";
  }
}

async function perform() {
  const op = action.value,
    guard = checkpoint();
  if (busy.value || !op) return;
  busy.value = true;
  error.value = "";
  try {
    if (op.kind === "import-encrypted") {
      const inner = await decryptFullBackup(op.envelope, password.value);
      const data = schema.parse(inner.library);
      const encrypted = inner.vault ? vaultSchema.parse(inner.vault) : null;
      if (encrypted) checkReferences(encrypted, data);
      password.value = "";
      action.value = { kind: "import", data, encrypted };
      busy.value = false;
      if (!encrypted) {
        // Complete immediately if there's no vault inside
        await finishImport(data, null, guard);
      }
      return;
    }

    if (op.kind === "import" && op.encrypted) {
      const raw = await readMaster(op.encrypted, password.value);
      try {
        const key = await dataKey(raw);
        await verifyInventory(op.encrypted, key);
        for (const record of op.encrypted.records) {
          guard();
          await decryptRecord(key, op.encrypted, record);
        }
      } finally {
        raw.fill(0);
        password.value = "";
      }
    }

    if (op.kind === "clear") {
      await updatePair(
        async (s) => {
          if (s.privateData) await forgetBiometrics();
          s.data.sections = [];
          s.data.lists = [];
          s.privateData = null;
        },
        revision.value,
        guard,
      );
      close();
      emit("notice", "Biblioteca actualizada");
      return;
    }

    await finishImport(op.data, op.encrypted, guard);
  } catch (e) {
    error.value =
      e instanceof Error && e.name === "Error"
        ? e.message
        : "No se pudo verificar el respaldo. Comprueba la contraseña y el archivo.";
  } finally {
    busy.value = false;
    password.value = "";
  }
}

async function finishImport(
  data: Library,
  encrypted: Vault | null,
  guard: () => void,
) {
  await updatePair(
    async (s) => {
      if (s.privateData && encrypted) await forgetBiometrics();
      const protectedIds = s.privateData?.protectedLists || [];
      const keep = encrypted
        ? []
        : s.data.lists.filter((l) => protectedIds.includes(l.id));
      if (data.lists.some((l) => keep.some((old) => old.id === l.id)))
        throw Error(
          "El respaldo contiene una lista con el mismo ID que una lista protegida. Se canceló la importación.",
        );
      s.data.sections = data.sections;
      s.data.lists = [...data.lists, ...keep];
      if (encrypted) s.privateData = encrypted;
    },
    revision.value,
    guard,
  );
  close();
  emit("notice", "Biblioteca actualizada");
}

async function download() {
  try {
    await exportLibrary();
    emit("notice", "Respaldo exportado");
  } catch {
    emit("notice", "No se pudo exportar el respaldo.");
  }
}

async function downloadEncrypted() {
  exportError.value = "";
  if (exportPhrase.value.length < 8) {
    exportError.value = "Usa una frase de al menos 8 caracteres.";
    return;
  }
  if (exportPhrase.value !== exportPhraseRepeat.value) {
    exportError.value = "Las frases no coinciden.";
    return;
  }
  busy.value = true;
  try {
    await exportEncryptedLibrary(exportPhrase.value);
    exportPhrase.value = "";
    exportPhraseRepeat.value = "";
    showEncryptedExport.value = false;
    emit("notice", "Respaldo cifrado exportado");
  } catch (e) {
    exportError.value =
      e instanceof Error ? e.message : "No se pudo exportar cifrado.";
  } finally {
    busy.value = false;
  }
}

function pickBookmarks() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".html,.htm,text/html";
  input.onchange = async () => {
    try {
      const f = input.files?.[0];
      if (!f) return;
      const html = await f.text();
      const items = parseBookmarksHtml(html);
      if (!items.length) {
        emit("notice", "No se encontraron enlaces http(s) válidos.");
        return;
      }
      bookmarkPreview.value = {
        name: "Marcadores " + new Date().toLocaleDateString("es"),
        items,
      };
    } catch {
      emit("notice", "No se pudo leer el archivo de marcadores.");
    }
  };
  input.click();
}

async function confirmBookmarksImport() {
  const prev = bookmarkPreview.value;
  if (!prev) return;
  busy.value = true;
  try {
    await change((db) => {
      db.lists.push({
        ...collection(true),
        name: prev.name.trim() || "Marcadores importados",
        updatedAt: now(),
        links: prev.items.map((item) => ({
          id: uid(),
          title: item.title,
          url: item.url,
          note: item.note,
          showFavicon: false,
          tags: ["importado"],
          favorite: false,
        })),
      });
    }, library.value.revision);
    bookmarkPreview.value = undefined;
    emit("notice", `Se importaron ${prev.items.length} marcadores.`);
  } catch (e) {
    emit("notice", e instanceof Error ? e.message : "Error al importar.");
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <h1>Respaldo y ajustes</h1>
  <p class="intro">Administra la apariencia, seguridad y datos locales.</p>

  <!-- Apariencia del código (Fase 2) -->
  <section class="settings">
    <h2>Apariencia del código</h2>
    <p>Personaliza el editor y los bloques de código (100% sin conexión).</p>
    <div class="prefs-grid">
      <label
        >Tema de resaltado
        <select v-model="prefs.codeTheme">
          <option v-for="t in CODE_THEMES" :key="t.id" :value="t.id">
            {{ t.label }}
          </option>
        </select>
      </label>
      <label
        >Tipografía
        <select v-model="prefs.codeFont">
          <option v-for="f in CODE_FONTS" :key="f.id" :value="f.id">
            {{ f.label }}
          </option>
        </select>
      </label>
      <label
        >Tamaño de fuente ({{ prefs.fontSize }} px)
        <input
          type="range"
          min="12"
          max="20"
          step="1"
          v-model.number="prefs.fontSize"
        />
      </label>
    </div>
    <div class="row prefs-checks">
      <label class="checkbox"
        ><input type="checkbox" v-model="prefs.lineNumbers" />Números de
        línea</label
      >
      <label class="checkbox"
        ><input type="checkbox" v-model="prefs.lineWrap" />Ajuste de línea
        (wrap)</label
      >
      <label class="checkbox"
        ><input type="checkbox" v-model="prefs.ligatures" />Ligaduras</label
      >
    </div>
    <pre
      class="theme-preview"
      :style="{
        background: previewResult.bg,
        color: previewResult.fg,
        fontFamily:
          CODE_FONTS.find((f) => f.id === prefs.codeFont)?.family || 'monospace',
        fontSize: prefs.fontSize + 'px',
        fontVariantLigatures: prefs.ligatures ? 'normal' : 'none',
      }"
    ><code><span v-for="(line, li) in previewResult.lines" :key="li" class="preview-line"><span v-for="(tok, ti) in line" :key="ti" :style="tok.color ? { color: tok.color } : undefined">{{ tok.content }}</span></span></code></pre>
  </section>

  <!-- Privacidad y bóveda (Fase 1 + Fase 5) -->
  <section class="settings">
    <h2>Privacidad y bóveda</h2>
    <label
      >Bloqueo automático por inactividad
      <select v-model.number="prefs.vaultAutoLockMinutes">
        <option
          v-for="opt in AUTO_LOCK_OPTIONS"
          :key="opt.value"
          :value="opt.value"
        >
          {{ opt.label }}
        </option>
      </select>
    </label>
    <label class="checkbox">
      <input type="checkbox" v-model="prefs.showFavicons" />
      Mostrar favicons de enlaces (desactivado por defecto para no revelar
      dominios a Google)
    </label>
  </section>

  <!-- Paquetes de inicio (Fase 6) -->
  <section class="settings">
    <h2>Paquetes de inicio</h2>
    <p>
      Importa colecciones listas de Git, SQL, Linux, Docker, Java, Python, npm y
      Gradle/Android.
    </p>
    <button class="secondary" @click="showPacks = true">
      <Package :size="16" />Explorar paquetes de inicio
    </button>
  </section>

  <!-- Marcadores HTML (Fase 5) -->
  <section class="settings">
    <h2>Importar marcadores</h2>
    <p>
      Importa un archivo HTML de marcadores (Chrome o Firefox) a una nueva lista
      de Links.
    </p>
    <button class="secondary" @click="pickBookmarks">
      <Bookmark :size="16" />Importar marcadores HTML
    </button>
  </section>

  <!-- Respaldo completo (Fase 0 + Fase 5) -->
  <section class="settings">
    <h2>Respaldo completo</h2>
    <p>
      El JSON normal incluye Códigos y Links públicos en texto legible. La
      bóveda y los enlaces protegidos siempre se exportan cifrados.
    </p>
    <p class="backup-status" :class="{ stale: backupStale }">
      <AlertTriangle v-if="backupStale" :size="15" />
      <span>Último respaldo: {{ lastBackupText }}</span>
      <small v-if="backupStale">(Recomendado hacer uno cada 7 días)</small>
    </p>
    <div class="row">
      <button class="primary" @click="download">
        <Download :size="16" />Exportar JSON
      </button>
      <button class="secondary" @click="showEncryptedExport = true">
        <LockKeyhole :size="16" />Exportar cifrado
      </button>
      <button class="secondary" @click="file?.click()">
        <Upload :size="16" />Importar JSON
      </button>
      <input
        ref="file"
        type="file"
        accept=".json,application/json"
        hidden
        @change="read"
      />
    </div>
  </section>

  <section class="settings">
    <h2>Limpiar biblioteca</h2>
    <p>Elimina todas las colecciones de este dispositivo.</p>
    <button class="danger" @click="ask({ kind: 'clear' })">
      <Trash2 :size="16" />Limpiar datos
    </button>
  </section>

  <Overlay
    v-if="showEncryptedExport"
    title="Exportar respaldo cifrado"
    @close="!busy && (showEncryptedExport = false)"
  >
    <form @submit.prevent="downloadEncrypted">
      <p>
        Todo el archivo (incluida la biblioteca pública) se cifrará con
        AES-GCM y PBKDF2 (600 000 iteraciones).
      </p>
      <label
        >Frase de cifrado
        <input
          v-model="exportPhrase"
          type="password"
          minlength="8"
          required
          autocomplete="new-password"
        />
      </label>
      <label
        >Confirmar frase
        <input
          v-model="exportPhraseRepeat"
          type="password"
          minlength="8"
          required
          autocomplete="new-password"
        />
      </label>
      <p v-if="exportError" class="error" role="alert">{{ exportError }}</p>
      <footer>
        <button
          type="button"
          class="secondary"
          :disabled="busy"
          @click="showEncryptedExport = false"
        >
          Cancelar
        </button>
        <button class="primary" :disabled="busy">Exportar cifrado</button>
      </footer>
    </form>
  </Overlay>

  <Overlay
    v-if="bookmarkPreview"
    title="Vista previa de marcadores"
    @close="!busy && (bookmarkPreview = undefined)"
  >
    <form @submit.prevent="confirmBookmarksImport">
      <label
        >Nombre de la nueva lista
        <input v-model.trim="bookmarkPreview.name" required />
      </label>
      <p class="muted" style="font-size: 13px">
        Se importarán {{ bookmarkPreview.items.length }} enlaces http(s)
        válidos.
      </p>
      <ul class="bm-list">
        <li v-for="(item, idx) in bookmarkPreview.items.slice(0, 15)" :key="idx">
          <strong>{{ item.title }}</strong>
          <small>{{ item.url }}</small>
        </li>
        <li v-if="bookmarkPreview.items.length > 15" class="muted">
          … y {{ bookmarkPreview.items.length - 15 }} más.
        </li>
      </ul>
      <footer>
        <button
          type="button"
          class="secondary"
          :disabled="busy"
          @click="bookmarkPreview = undefined"
        >
          Cancelar
        </button>
        <button class="primary" :disabled="busy">Importar marcadores</button>
      </footer>
    </form>
  </Overlay>

  <Overlay
    v-if="action"
    :title="
      action.kind === 'clear'
        ? 'Limpiar biblioteca'
        : action.kind === 'import-encrypted'
          ? 'Descifrar respaldo'
          : 'Importar respaldo'
    "
    @close="!busy && close()"
  >
    <form @submit.prevent="perform">
      <p v-if="action.kind === 'clear'">
        Se eliminarán las colecciones, los archivados, la bóveda y todas las
        listas protegidas.
      </p>
      <template v-else-if="action.kind === 'import-encrypted'">
        <p>
          Este respaldo está completamente cifrado. Introduce la frase de
          cifrado para abrirlo.
        </p>
        <label
          >Frase de cifrado
          <input
            required
            type="password"
            v-model="password"
            autocomplete="off"
          />
        </label>
      </template>
      <template v-else>
        <p>
          Se importarán {{ action.data.sections.length }} secciones y
          {{ action.data.lists.length }} listas.
          {{
            action.encrypted
              ? "La bóveda del respaldo sustituirá la actual."
              : vault
                ? "Se conservarán la bóveda local y sus listas protegidas."
                : "Se reemplazará la biblioteca pública."
          }}
        </p>
        <label v-if="action.encrypted"
          >Contraseña maestra del respaldo<input
            required
            type="password"
            v-model="password"
            autocomplete="off"
        /></label>
      </template>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" class="secondary" :disabled="busy" @click="close">
          Cancelar
        </button>
        <button class="primary" :disabled="busy">
          {{
            action.kind === "clear"
              ? "Limpiar datos"
              : action.kind === "import-encrypted"
                ? "Descifrar"
                : "Importar"
          }}
        </button>
      </footer>
    </form>
  </Overlay>

  <StarterPacksModal
    v-if="showPacks"
    @close="showPacks = false"
    @notice="emit('notice', $event)"
  />
</template>
<style scoped>
.prefs-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 12px;
  margin-top: 12px;
}
.prefs-checks {
  margin: 10px 0 14px;
  gap: 18px;
}
.theme-preview {
  padding: 14px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  overflow-x: auto;
  line-height: 1.55;
}
.preview-line {
  display: block;
}
.backup-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--sub);
  margin: 6px 0 14px;
}
.backup-status.stale {
  color: #edc77f;
}
.bm-list {
  list-style: none;
  padding: 0;
  margin: 10px 0;
  max-height: 240px;
  overflow-y: auto;
  display: grid;
  gap: 6px;
}
.bm-list li {
  background: #0e1115;
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 12px;
}
.bm-list small {
  display: block;
  color: var(--sub);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
