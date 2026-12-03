<script setup lang="ts">
import { shallowRef, ref, watch } from "vue";
import { Download, Upload, Trash2 } from "lucide-vue-next";
import { schema, type Library } from "../../data/library";
import {
  checkReferences,
  vaultSchema,
  verifyInventory,
  decryptRecord,
  type Vault,
} from "../../data/vault";
import { library, vault, updatePair } from "../../data/storage";
import { dataKey } from "../../utils/vaultCrypto.js";
import {
  checkpoint,
  readMaster,
  forgetBiometrics,
  generation,
} from "../vault/session";
import { exportLibrary } from "../../services/backup";
import Overlay from "../../components/ui/Overlay.vue";
const emit = defineEmits<{ notice: [msg: string] }>();
const file = ref<HTMLInputElement>(),
  password = ref(""),
  error = ref(""),
  busy = ref(false);
type Import = { kind: "import"; data: Library; encrypted: Vault | null };
const action = shallowRef<Import | { kind: "clear" }>(),
  revision = ref(0);
function close() {
  action.value = undefined;
  password.value = "";
  error.value = "";
}
watch(generation, close, { flush: "sync" });
function ask(operation: NonNullable<typeof action.value>) {
  close();
  revision.value = library.value.revision;
  action.value = operation;
}
async function read() {
  const guard = checkpoint();
  try {
    const input = file.value?.files?.[0];
    if (!input) return;
    const json = JSON.parse(await input.text());
    guard();
    if (json.format === "CodeVault") {
      if (json.version !== 2) throw Error();
      const data = schema.parse(json.library),
        encrypted = vaultSchema.parse(json.vault);
      checkReferences(encrypted, data);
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
    await updatePair(
      async (s) => {
        if (s.privateData && (op.kind === "clear" || op.encrypted))
          await forgetBiometrics();
        if (op.kind === "clear") {
          s.data.sections = [];
          s.data.lists = [];
          s.privateData = null;
          return;
        }
        const protectedIds = s.privateData?.protectedLists || [];
        const keep = op.encrypted
          ? []
          : s.data.lists.filter((l) => protectedIds.includes(l.id));
        if (op.data.lists.some((l) => keep.some((old) => old.id === l.id)))
          throw Error(
            "El respaldo contiene una lista con el mismo ID que una lista protegida. Se canceló la importación.",
          );
        s.data.sections = op.data.sections;
        s.data.lists = [...op.data.lists, ...keep];
        if (op.encrypted) s.privateData = op.encrypted;
      },
      revision.value,
      guard,
    );
    close();
    emit("notice", "Biblioteca actualizada");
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
async function download() {
  try {
    await exportLibrary();
  } catch {
    emit("notice", "No se pudo exportar el respaldo.");
  }
}
</script>
<template>
  <h1>Respaldo y ajustes</h1>
  <p class="intro">Administra los datos guardados en este dispositivo.</p>
  <section class="settings">
    <h2>Respaldo completo</h2>
    <p>
      El JSON incluye Códigos y Links públicos en texto legible. La bóveda y los
      enlaces protegidos se exportan cifrados.
    </p>
    <div class="row">
      <button class="primary" @click="download">
        <Download />Exportar JSON</button
      ><button class="secondary" @click="file?.click()">
        <Upload />Importar JSON</button
      ><input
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
      <Trash2 />Limpiar datos
    </button>
  </section>
  <Overlay
    v-if="action"
    :title="
      action.kind === 'clear' ? 'Limpiar biblioteca' : 'Importar respaldo'
    "
    @close="!busy && close()"
    ><form @submit.prevent="perform">
      <p v-if="action.kind === 'clear'">
        Se eliminarán las colecciones, los archivados, la bóveda y todas las
        listas protegidas.
      </p>
      <template v-else
        ><p>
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
            autocomplete="off" /></label
      ></template>
      <p v-if="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" class="secondary" :disabled="busy" @click="close">
          Cancelar</button
        ><button class="primary" :disabled="busy">
          {{ action.kind === "clear" ? "Limpiar datos" : "Importar" }}
        </button>
      </footer>
    </form></Overlay
  >
</template>
