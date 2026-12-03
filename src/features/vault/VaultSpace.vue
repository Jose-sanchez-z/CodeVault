<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from "vue";
import { useRouter, useRoute } from "vue-router";
import {
  LockKeyhole,
  Plus,
  Eye,
  EyeOff,
  Copy,
  Pencil,
  Trash2,
  Dices,
  ArrowLeft,
  ShieldCheck,
} from "lucide-vue-next";
import { library, vault } from "../../data/storage";
import { icons, link, type List, type LinkItem, uid } from "../../data/library";
import {
  groupSchema,
  accountSchema,
  encryptRecord,
  decryptRecord,
  type Account,
  type Group,
} from "../../data/vault";
import { generatePassword } from "../../utils/vaultCrypto.js";
import { generation, editVault, sessionKey, lock } from "./session";
import { copySecret, seconds, clipboardStatus } from "./clipboard";
import { symbols } from "../../services/ui";
import Overlay from "../../components/ui/Overlay.vue";
import LinkFields from "../links/LinkFields.vue";
import LinkCard from "../links/LinkCard.vue";
import VaultGate from "./VaultGate.vue";
const router = useRouter(),
  route = useRoute(),
  mountedGeneration = generation.value;
const props = defineProps<{ list?: List }>();
const emit = defineEmits<{ exit: []; notice: [msg: string] }>();
const key = sessionKey,
  selected = ref(""),
  revealed = ref(""),
  error = ref(""),
  busy = ref(false),
  ready = ref(false);
const groups = ref<(Group & { id: string })[]>([]),
  accounts = ref<(Account & { id: string; parent: string })[]>([]),
  links = ref<LinkItem[]>([]);
const group = computed(() => groups.value.find((g) => g.id === selected.value));
const secured = computed(
  () => !!props.list && vault.value?.protectedLists.includes(props.list.id),
);
type Form =
  | { type: "section"; id: string; fields: Group }
  | { type: "account"; id: string; fields: Account }
  | { type: "link"; id: string; fields: LinkItem };
const form = ref<Form>(),
  confirm = ref<{ title: string; text: string; run: () => Promise<void> }>(),
  editRevision = ref(0);
const length = ref(24),
  symbolsOn = ref(true);
let load = 0;
onBeforeUnmount(() => {
  load++;
  groups.value = [];
  accounts.value = [];
  links.value = [];
  form.value = undefined;
  confirm.value = undefined;
  revealed.value = "";
  if (mountedGeneration === generation.value) lock();
});
watch(
  [key, vault, () => props.list?.id],
  async () => {
    const seq = ++load,
      v = vault.value,
      k = key.value;
    groups.value = [];
    accounts.value = [];
    links.value = [];
    ready.value = false;
    revealed.value = "";
    if (!v || !k) return;
    const visible = v.records.filter((r) =>
      props.list
        ? r.type === "link" && r.parent === props.list.id
        : r.type !== "link",
    );
    try {
      const decoded = await Promise.all(
        visible.map(async (r) => ({ r, value: await decryptRecord(k, v, r) })),
      );
      if (seq !== load || key.value !== k) return;
      for (const { r, value } of decoded) {
        if (r.type === "section")
          groups.value.push({ ...groupSchema.parse(value), id: r.id });
        else if (r.type === "account")
          accounts.value.push({
            ...accountSchema.parse(value),
            id: r.id,
            parent: r.parent,
          });
        else links.value.push(link.parse(value));
      }
      ready.value = true;
    } catch {
      if (seq === load) {
        emit("notice", "No se pudieron autenticar los datos cifrados.");
        lock();
      }
    }
  },
  { immediate: true },
);
function start(f: Form) {
  editRevision.value = library.value.revision;
  form.value = f;
  error.value = "";
}
function section(g?: Group & { id: string }) {
  start({
    type: "section",
    id: g?.id || uid(),
    fields: { name: g?.name || "", icon: g?.icon || "layers" },
  });
}
function account(a?: Account & { id: string }) {
  start({
    type: "account",
    id: a?.id || uid(),
    fields: a
      ? accountSchema.parse(a)
      : { title: "", user: "", password: "", url: "", notes: "" },
  });
}
function linkForm(l?: LinkItem) {
  const id = l?.id || uid();
  start({
    type: "link",
    id,
    fields: l
      ? link.parse(l)
      : { id, title: "", url: "", note: "", showFavicon: true },
  });
}
async function run(work: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await work();
    form.value = undefined;
    confirm.value = undefined;
  } catch (e) {
    error.value =
      e instanceof Error && !("issues" in e)
        ? e.message
        : "Revisa los campos antes de guardar.";
  } finally {
    busy.value = false;
  }
}
function save() {
  const f = form.value;
  if (!f) return;
  run(() =>
    editVault(async (v, _db, k) => {
      const parent =
        f.type === "section"
          ? ""
          : f.type === "account"
            ? selected.value
            : props.list!.id;
      const value =
        f.type === "section"
          ? groupSchema.parse(f.fields)
          : f.type === "account"
            ? accountSchema.parse(f.fields)
            : link.parse(f.fields);
      const r = await encryptRecord(
        k,
        v,
        { id: f.id, type: f.type, parent },
        value,
      );
      const index = v.records.findIndex((x) => x.id === f.id);
      if (index < 0) v.records.push(r);
      else v.records[index] = r;
    }, editRevision.value),
  );
}
function ask(
  title: string,
  text: string,
  action: (rev: number) => Promise<void>,
) {
  const rev = library.value.revision;
  error.value = "";
  confirm.value = { title, text, run: () => action(rev) };
}
function remove(id: string) {
  ask("Eliminar", "El elemento se eliminará de la bóveda.", (rev) =>
    editVault((v) => {
      v.records = v.records.filter((r) => r.id !== id && r.parent !== id);
    }, rev),
  );
}
async function protect() {
  const listId = props.list!.id;
  await run(() =>
    editVault(async (v, db, k) => {
      const l = db.lists.find((x) => x.id === listId)!;
      if (v.protectedLists.includes(listId))
        throw Error("La lista ya está protegida.");
      for (const item of l.links)
        v.records.push(
          await encryptRecord(
            k,
            v,
            { id: item.id, type: "link", parent: l.id },
            item,
          ),
        );
      v.protectedLists.push(l.id);
      l.links = [];
    }, library.value.revision),
  );
}
function release(deleting: boolean) {
  const listId = props.list!.id,
    path = route.fullPath;
  ask(
    deleting ? "Eliminar lista protegida" : "Quitar protección",
    deleting
      ? "Se eliminarán la lista y sus enlaces."
      : "Los enlaces quedarán visibles y se exportarán en texto plano.",
    async (rev) => {
      await editVault(async (v, db, k) => {
        const l = db.lists.find((x) => x.id === listId)!;
        if (deleting) db.lists = db.lists.filter((x) => x.id !== listId);
        else
          l.links = await Promise.all(
            v.records
              .filter((r) => r.type === "link" && r.parent === listId)
              .map(async (r) => link.parse(await decryptRecord(k, v, r))),
          );
        v.records = v.records.filter(
          (r) => !(r.type === "link" && r.parent === listId),
        );
        v.protectedLists = v.protectedLists.filter((id) => id !== listId);
      }, rev);
      if (route.fullPath === path) await router.replace("/links");
    },
  );
}
async function copy(value: string) {
  try {
    await copySecret(value);
  } catch {
    emit("notice", "No se pudo copiar la contraseña.");
  }
}
</script>
<template>
  <div class="vaultspace">
    <button v-if="list" class="back" @click="$emit('exit')">
      <ArrowLeft :size="16" />Links
    </button>
    <div class="detailhead">
      <span class="vaulticon"><LockKeyhole /></span>
      <div>
        <h1>{{ list?.name || "Bóveda de Contraseñas" }}</h1>
        <p>
          {{
            list
              ? "Protección con clave maestra"
              : "Credenciales cifradas en este dispositivo"
          }}
        </p>
      </div>
      <button v-if="key" class="secondary" @click="lock">
        <LockKeyhole :size="15" />Bloquear
      </button>
    </div>
    <VaultGate v-if="!key" /><template v-else-if="ready">
      <template v-if="list"
        ><section v-if="!secured" class="settings">
          <h2>Proteger lista</h2>
          <p>Sus enlaces se cifrarán. El nombre de la lista seguirá visible.</p>
          <button class="primary" :disabled="busy" @click="protect">
            <ShieldCheck />Proteger con clave maestra
          </button>
        </section>
        <template v-else
          ><div class="row">
            <button class="primary" @click="linkForm()">
              <Plus />Nuevo enlace</button
            ><button class="secondary" @click="release(false)">
              Quitar protección</button
            ><button class="secondary" @click="release(true)">
              Eliminar lista
            </button>
          </div>
          <LinkCard
            v-for="l in links"
            :key="l.id"
            :link="l"
            @edit="linkForm(l)"
            @remove="remove(l.id)"
            @notice="emit('notice', $event)"
          />
          <p v-if="!links.length" class="empty">
            Aún no hay enlaces.
          </p></template
        ></template
      >
      <template v-else-if="!group"
        ><div class="sectionhead">
          <h2>Mis secciones</h2>
          <button class="primary" @click="section()">
            <Plus />Nueva sección
          </button>
        </div>
        <div class="cardgrid">
          <article class="settings" v-for="g in groups" :key="g.id">
            <button @click="selected = g.id">
              <component :is="symbols[g.icon]" /><strong>{{ g.name }}</strong>
            </button>
            <p>
              {{ accounts.filter((a) => a.parent === g.id).length }} cuentas
            </p>
            <button class="secondary" @click="section(g)">
              <Pencil :size="14" />Editar sección
            </button>
          </article>
        </div>
        <p class="empty" v-if="!groups.length">
          Crea una sección para guardar tus cuentas.
        </p></template
      >
      <template v-else
        ><button
          class="back"
          @click="
            selected = '';
            revealed = '';
          "
        >
          <ArrowLeft :size="16" />Mis secciones
        </button>
        <div class="sectionhead">
          <h2>{{ group.name }}</h2>
          <button class="primary" @click="account()">
            <Plus />Nueva cuenta
          </button>
        </div>
        <article
          class="settings"
          v-for="a in accounts.filter((a) => a.parent === group!.id)"
          :key="a.id"
        >
          <h2>{{ a.title }}</h2>
          <p>{{ a.user }}</p>
          <div class="secretline">
            <code>{{ revealed === a.id ? a.password : "••••••••" }}</code
            ><button
              class="iconbtn"
              :aria-label="
                revealed === a.id ? 'Ocultar contraseña' : 'Revelar contraseña'
              "
              @click="revealed = revealed === a.id ? '' : a.id"
            >
              <component
                :is="revealed === a.id ? EyeOff : Eye"
                :size="16"
              /></button
            ><button
              class="iconbtn"
              aria-label="Copiar contraseña"
              @click="copy(a.password)"
            >
              <Copy :size="16" />
            </button>
          </div>
          <p v-if="a.url">{{ a.url }}</p>
          <details v-if="a.notes">
            <summary>Notas y códigos 2FA</summary>
            <p class="vaultnotes">{{ a.notes }}</p>
          </details>
          <div class="row">
            <button class="secondary" @click="account(a)">
              <Pencil :size="14" />Editar</button
            ><button class="secondary" @click="remove(a.id)">
              <Trash2 :size="14" />Eliminar
            </button>
          </div>
        </article>
        <p v-if="!accounts.some((a) => a.parent === group!.id)" class="empty">
          Aún no hay cuentas en esta sección.
        </p></template
      >
      <div v-if="seconds" role="status" class="cliptime">
        Limpieza del portapapeles en {{ seconds }} s
        <progress :value="seconds" max="30" />
      </div>
      <small v-else role="status">{{ clipboardStatus }}</small></template
    >
    <p v-if="error && !confirm && !form" role="alert">{{ error }}</p>
    <Overlay
      v-if="form"
      :title="
        form.type === 'section'
          ? 'Sección'
          : form.type === 'account'
            ? 'Cuenta'
            : 'Enlace'
      "
      @close="form = undefined"
      ><form @submit.prevent="save">
        <template v-if="form.type === 'section'"
          ><label
            >Nombre<input
              required
              v-model="form.fields.name"
              autofocus /></label
          ><label
            >Icono<select v-model="form.fields.icon">
              <option v-for="i in icons" :key="i">{{ i }}</option>
            </select></label
          ></template
        ><template v-else-if="form.type === 'account'"
          ><label
            >Plataforma / Título<input
              required
              v-model="form.fields.title"
              autofocus /></label
          ><label
            >Usuario / Correo<input
              v-model="form.fields.user"
              autocomplete="off" /></label
          ><label
            >Contraseña<input
              type="password"
              required
              v-model="form.fields.password"
              autocomplete="new-password"
          /></label>
          <details>
            <summary>Generador de contraseñas</summary>
            <label
              >Longitud<input
                type="number"
                min="12"
                max="128"
                v-model.number="length" /></label
            ><label class="checkbox"
              ><input type="checkbox" v-model="symbolsOn" />Incluir
              símbolos</label
            ><button
              type="button"
              class="secondary"
              :disabled="
                !Number.isInteger(length) || length < 12 || length > 128
              "
              @click="
                form.fields.password = generatePassword(
                  length,
                  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789' +
                    (symbolsOn ? '!?@#$%&*-_' : ''),
                )
              "
            >
              <Dices :size="16" />Generar contraseña
            </button>
          </details>
          <label
            >URL opcional<input v-model="form.fields.url" type="url" /></label
          ><label
            >Notas / Códigos 2FA<textarea
              v-model="form.fields.notes"
            /></label></template
        ><LinkFields v-else :draft="form.fields" />
        <p role="alert">{{ error }}</p>
        <footer>
          <button type="button" class="secondary" @click="form = undefined">
            Cancelar</button
          ><button class="primary" :disabled="busy">Guardar</button>
        </footer>
      </form></Overlay
    >
    <Overlay v-if="confirm" :title="confirm.title" @close="confirm = undefined"
      ><p>{{ confirm.text }}</p>
      <p role="alert">{{ error }}</p>
      <footer>
        <button class="secondary" @click="confirm = undefined">Cancelar</button
        ><button class="primary" :disabled="busy" @click="run(confirm.run)">
          Confirmar
        </button>
      </footer></Overlay
    >
  </div>
</template>
<style scoped>
.vaultspace {
  --accent: #b6a4fb;
}
.vaulticon {
  display: inline-grid;
  place-items: center;
  background: #282337;
  color: #c7b7ff;
  border: 1px solid #474058;
  border-radius: 12px;
  width: 48px;
  height: 48px;
  flex: none;
}
.vaultgate {
  max-width: 480px;
  margin: 32px auto;
  padding: 26px;
}
.vaultgate .vaulticon {
  margin-bottom: 15px;
}
.detailhead {
  flex-wrap: wrap;
}
.detailhead > .secondary {
  margin-left: auto;
}
.secretline {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  background: #101218;
  padding: 10px;
  border-radius: 8px;
}
.secretline code {
  margin-right: auto;
  overflow-wrap: anywhere;
}
.vaultnotes {
  white-space: pre-wrap;
}
.vaultspace details,
.vaultspace article > .row {
  margin-top: 14px;
}
.cliptime {
  font-size: 12px;
  color: var(--sub);
  margin: 16px 0;
}
.cliptime progress {
  height: 4px;
  accent-color: var(--accent);
}
</style>
