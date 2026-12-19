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
  ShieldAlert,
  Star,
  Search,
  KeyRound,
  History,
  X,
} from "lucide-vue-next";
import { library, vault } from "../../data/storage";
import {
  icons,
  link,
  now,
  type List,
  type LinkItem,
  uid,
} from "../../data/library";
import {
  groupSchema,
  accountSchema,
  encryptRecord,
  decryptRecord,
  type Account,
  type Group,
} from "../../data/vault";
import { AUTO_LOCK_OPTIONS, prefs } from "../../data/prefs";
import { generatePassword } from "../../utils/vaultCrypto.js";
import { evaluatePassword } from "../../utils/passwordStrength";
import { isValidTotp } from "../../utils/totp";
import {
  generation,
  editVault,
  sessionKey,
  lock,
  resetIdleTimer,
  changeMasterPassword,
} from "./session";
import { copySecret, seconds, clipboardStatus } from "./clipboard";
import { copy as copyPlain, symbols } from "../../services/ui";
import Overlay from "../../components/ui/Overlay.vue";
import PasswordMeter from "../../components/ui/PasswordMeter.vue";
import TotpBadge from "./TotpBadge.vue";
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
  revealedHistory = ref(""),
  revealedField = ref(""),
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

const searchQuery = ref("");
const onlyFavorites = ref(false);
const showHealth = ref(false);
const showSettings = ref(false);
const currentMaster = ref("");
const newMaster = ref("");
const repeatMaster = ref("");
const masterError = ref("");
const masterBusy = ref(false);

type Form =
  | { type: "section"; id: string; fields: Group }
  | { type: "account"; id: string; parent: string; fields: Account; originalPassword?: string }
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
  revealedHistory.value = "";
  revealedField.value = "";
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
    revealedHistory.value = "";
    revealedField.value = "";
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

watch(() => prefs.vaultAutoLockMinutes, resetIdleTimer);

const searchActive = computed(
  () => !!searchQuery.value.trim() || onlyFavorites.value,
);

// Search strictly over title, user, url — NEVER password.
const visibleAccounts = computed(() => {
  const q = searchQuery.value.trim().toLocaleLowerCase();
  return accounts.value
    .filter((a) => {
      if (!searchActive.value && group.value && a.parent !== group.value.id)
        return false;
      if (onlyFavorites.value && !a.favorite) return false;
      if (q) {
        const haystack = `${a.title}\n${a.user}\n${a.url}`.toLocaleLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => Number(b.favorite) - Number(a.favorite));
});

const healthReport = computed(() => {
  const pwCounts = new Map<string, number>();
  for (const a of accounts.value) {
    pwCounts.set(a.password, (pwCounts.get(a.password) || 0) + 1);
  }
  const twelveMonthsMs = 365 * 24 * 60 * 60 * 1000;
  const threshold = Date.now() - twelveMonthsMs;
  const repeated = accounts.value.filter(
    (a) => (pwCounts.get(a.password) || 0) > 1,
  );
  const weak = accounts.value.filter(
    (a) => evaluatePassword(a.password).score <= 1 || a.password.length < 10,
  );
  const stale = accounts.value.filter((a) => {
    const last = a.changedAt || a.history?.[0]?.changedAt;
    if (!last) return false;
    return new Date(last).getTime() < threshold;
  });
  return {
    repeated,
    weak,
    stale,
    totalIssues: new Set([...repeated, ...weak, ...stale].map((a) => a.id)).size,
  };
});

const lastMasterChange = computed(() => {
  if (!vault.value?.changedAt) return "Sin registro";
  try {
    return new Date(vault.value.changedAt).toLocaleString("es");
  } catch {
    return vault.value.changedAt;
  }
});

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
function account(a?: Account & { id: string; parent: string }) {
  const parsed = a
    ? accountSchema.parse(a)
    : {
        title: "",
        user: "",
        password: "",
        url: "",
        notes: "",
        totp: "",
        favorite: false,
        history: [],
        fields: [],
      };
  start({
    type: "account",
    id: a?.id || uid(),
    parent: a?.parent || selected.value,
    originalPassword: a?.password,
    fields: structuredClone(parsed),
  });
}
function linkForm(l?: LinkItem) {
  const id = l?.id || uid();
  start({
    type: "link",
    id,
    fields: l
      ? link.parse(l)
      : {
          id,
          title: "",
          url: "",
          note: "",
          showFavicon: true,
          tags: [],
          favorite: false,
        },
  });
}

function addField(fields: Account["fields"]) {
  fields.push({ label: "", value: "", secret: false });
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
            ? f.parent
            : props.list!.id;
      let value: unknown;
      if (f.type === "section") {
        value = groupSchema.parse(f.fields);
      } else if (f.type === "account") {
        if (f.fields.totp.trim() && !isValidTotp(f.fields.totp)) {
          throw Error("El secreto TOTP no es válido (usa base32 u otpauth://).");
        }
        const cleanedFields = f.fields.fields.filter((x) => x.label.trim());
        let nextHistory = [...(f.fields.history || [])];
        let changedAt = f.fields.changedAt || now();
        if (
          f.originalPassword !== undefined &&
          f.originalPassword !== f.fields.password
        ) {
          nextHistory = [
            { password: f.originalPassword, changedAt: now() },
            ...nextHistory,
          ].slice(0, 5);
          changedAt = now();
        }
        value = accountSchema.parse({
          ...f.fields,
          totp: f.fields.totp.trim(),
          fields: cleanedFields,
          history: nextHistory,
          changedAt,
        });
      } else {
        value = link.parse(f.fields);
      }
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

async function toggleFavorite(a: Account & { id: string; parent: string }) {
  const rev = library.value.revision;
  try {
    await editVault(async (v, _db, k) => {
      const updated = accountSchema.parse({ ...a, favorite: !a.favorite });
      const r = await encryptRecord(
        k,
        v,
        { id: a.id, type: "account", parent: a.parent },
        updated,
      );
      const index = v.records.findIndex((x) => x.id === a.id);
      if (index >= 0) v.records[index] = r;
    }, rev);
  } catch (e) {
    emit("notice", e instanceof Error ? e.message : "No se pudo actualizar.");
  }
}

async function submitMasterChange() {
  if (masterBusy.value) return;
  masterError.value = "";
  if (newMaster.value.length < 12) {
    masterError.value = "La nueva contraseña debe tener al menos 12 caracteres.";
    return;
  }
  if (newMaster.value !== repeatMaster.value) {
    masterError.value = "Las nuevas contraseñas no coinciden.";
    return;
  }
  masterBusy.value = true;
  try {
    await changeMasterPassword(currentMaster.value, newMaster.value);
    currentMaster.value = "";
    newMaster.value = "";
    repeatMaster.value = "";
    showSettings.value = false;
    emit("notice", "Contraseña maestra actualizada");
  } catch (e) {
    masterError.value =
      e instanceof Error && e.name === "Error"
        ? e.message
        : "No se pudo cambiar la contraseña. Revisa la actual.";
  } finally {
    masterBusy.value = false;
  }
}

async function toggleProtectedLinkFav(l: LinkItem) {
  const rev = library.value.revision;
  try {
    await editVault(async (v, _db, k) => {
      const updated = link.parse({ ...l, favorite: !l.favorite });
      const r = await encryptRecord(
        k,
        v,
        { id: l.id, type: "link", parent: props.list!.id },
        updated,
      );
      const index = v.records.findIndex((x) => x.id === l.id);
      if (index >= 0) v.records[index] = r;
    }, rev);
  } catch (e) {
    emit("notice", e instanceof Error ? e.message : "No se pudo actualizar.");
  }
}

async function ask(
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
async function copyFieldValue(value: string, isSecret: boolean) {
  try {
    if (isSecret) await copySecret(value);
    else {
      await copyPlain(value);
      emit("notice", "Campo copiado");
    }
  } catch {
    emit("notice", "No se pudo copiar el campo.");
  }
}
function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("es");
  } catch {
    return iso;
  }
}
function sectionName(parentId: string) {
  return groups.value.find((g) => g.id === parentId)?.name || "";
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
      <div v-if="key" class="vault-actions">
        <button
          v-if="!list"
          class="secondary"
          type="button"
          @click="showHealth = true"
        >
          <ShieldAlert :size="15" />Salud
          <span v-if="healthReport.totalIssues" class="health-badge">{{
            healthReport.totalIssues
          }}</span>
        </button>
        <button
          v-if="!list"
          class="secondary"
          type="button"
          @click="showSettings = true"
        >
          <KeyRound :size="15" />Seguridad
        </button>
        <button class="secondary" @click="lock">
          <LockKeyhole :size="15" />Bloquear
        </button>
      </div>
    </div>
    <VaultGate v-if="!key" /><template v-else-if="ready">
      <template v-if="list">
        <section v-if="!secured" class="settings">
          <h2>Proteger lista</h2>
          <p>Sus enlaces se cifrarán. El nombre de la lista seguirá visible.</p>
          <button class="primary" :disabled="busy" @click="protect">
            <ShieldCheck />Proteger con clave maestra
          </button>
        </section>
        <template v-else>
          <div class="row">
            <button class="primary" @click="linkForm()">
              <Plus />Nuevo enlace
            </button>
            <button class="secondary" @click="release(false)">
              Quitar protección
            </button>
            <button class="secondary" @click="release(true)">
              Eliminar lista
            </button>
          </div>
          <LinkCard
            v-for="l in links"
            :key="l.id"
            :link="l"
            @edit="linkForm(l)"
            @remove="remove(l.id)"
            @toggle-favorite="toggleProtectedLinkFav(l)"
            @notice="emit('notice', $event)"
          />
          <p v-if="!links.length" class="empty">Aún no hay enlaces.</p>
        </template>
      </template>

      <template v-else>
        <!-- Vault search & favorite filter -->
        <div class="vault-toolbar">
          <div class="search vault-search">
            <Search :size="16" />
            <input
              v-model="searchQuery"
              aria-label="Buscar en la bóveda"
              placeholder="Buscar por título, usuario o URL…"
            />
            <button
              v-if="searchQuery"
              type="button"
              aria-label="Limpiar búsqueda de bóveda"
              @click="searchQuery = ''"
            >
              <X :size="15" />
            </button>
          </div>
          <button
            type="button"
            class="secondary"
            :class="{ 'fav-active': onlyFavorites }"
            @click="onlyFavorites = !onlyFavorites"
          >
            <Star :size="15" :fill="onlyFavorites ? 'currentColor' : 'none'" />
            Favoritos
          </button>
        </div>

        <template v-if="!group && !searchActive">
          <div class="sectionhead">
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
          </p>
        </template>

        <template v-else>
          <button
            v-if="group && !searchActive"
            class="back"
            @click="
              selected = '';
              revealed = '';
            "
          >
            <ArrowLeft :size="16" />Mis secciones
          </button>
          <div class="sectionhead">
            <h2>
              {{
                searchActive
                  ? onlyFavorites && !searchQuery.trim()
                    ? "Cuentas favoritas"
                    : "Resultados de búsqueda"
                  : group?.name
              }}
            </h2>
            <button v-if="group && !searchActive" class="primary" @click="account()">
              <Plus />Nueva cuenta
            </button>
          </div>
          <article class="settings" v-for="a in visibleAccounts" :key="a.id">
            <div class="acc-head">
              <div>
                <h2>{{ a.title }}</h2>
                <small v-if="searchActive" class="muted">{{
                  sectionName(a.parent)
                }}</small>
              </div>
              <button
                type="button"
                class="iconbtn"
                :aria-label="
                  a.favorite ? 'Quitar de favoritos' : 'Marcar como favorito'
                "
                @click="toggleFavorite(a)"
              >
                <Star
                  :size="16"
                  :fill="a.favorite ? '#edc77f' : 'none'"
                  :color="a.favorite ? '#edc77f' : 'currentColor'"
                />
              </button>
            </div>
            <p v-if="a.user">{{ a.user }}</p>
            <div class="secretline">
              <code>{{ revealed === a.id ? a.password : "••••••••" }}</code>
              <button
                class="iconbtn"
                :aria-label="
                  revealed === a.id
                    ? 'Ocultar contraseña'
                    : 'Revelar contraseña'
                "
                @click="revealed = revealed === a.id ? '' : a.id"
              >
                <component :is="revealed === a.id ? EyeOff : Eye" :size="16" />
              </button>
              <button
                class="iconbtn"
                aria-label="Copiar contraseña"
                @click="copy(a.password)"
              >
                <Copy :size="16" />
              </button>
            </div>

            <TotpBadge
              v-if="a.totp"
              :secret="a.totp"
              @notice="emit('notice', $event)"
            />

            <p v-if="a.url">{{ a.url }}</p>

            <div v-if="a.fields?.length" class="custom-fields">
              <div
                v-for="(f, idx) in a.fields"
                :key="idx"
                class="secretline custom-field-row"
              >
                <span class="cf-label">{{ f.label }}</span>
                <code>{{
                  f.secret && revealedField !== a.id + ':' + idx
                    ? "••••••"
                    : f.value
                }}</code>
                <button
                  v-if="f.secret"
                  type="button"
                  class="iconbtn"
                  :aria-label="
                    revealedField === a.id + ':' + idx
                      ? 'Ocultar campo'
                      : 'Revelar campo'
                  "
                  @click="
                    revealedField =
                      revealedField === a.id + ':' + idx ? '' : a.id + ':' + idx
                  "
                >
                  <component
                    :is="revealedField === a.id + ':' + idx ? EyeOff : Eye"
                    :size="15"
                  />
                </button>
                <button
                  type="button"
                  class="iconbtn"
                  :aria-label="'Copiar ' + f.label"
                  @click="copyFieldValue(f.value, f.secret)"
                >
                  <Copy :size="15" />
                </button>
              </div>
            </div>

            <details v-if="a.notes">
              <summary>Notas y códigos de respaldo</summary>
              <p class="vaultnotes">{{ a.notes }}</p>
            </details>

            <details v-if="a.history?.length">
              <summary>
                <History :size="14" style="display: inline; margin-right: 4px" />
                Historial de contraseñas ({{ a.history.length }})
              </summary>
              <div class="history-list">
                <div
                  v-for="(h, idx) in a.history"
                  :key="idx"
                  class="secretline history-row"
                >
                  <small class="muted">{{ formatDate(h.changedAt) }}</small>
                  <code>{{
                    revealedHistory === a.id + ':' + idx
                      ? h.password
                      : "••••••••"
                  }}</code>
                  <button
                    type="button"
                    class="iconbtn"
                    :aria-label="
                      revealedHistory === a.id + ':' + idx
                        ? 'Ocultar anterior'
                        : 'Revelar anterior'
                    "
                    @click="
                      revealedHistory =
                        revealedHistory === a.id + ':' + idx
                          ? ''
                          : a.id + ':' + idx
                    "
                  >
                    <component
                      :is="revealedHistory === a.id + ':' + idx ? EyeOff : Eye"
                      :size="15"
                    />
                  </button>
                  <button
                    type="button"
                    class="iconbtn"
                    aria-label="Copiar contraseña anterior"
                    @click="copy(h.password)"
                  >
                    <Copy :size="15" />
                  </button>
                </div>
              </div>
            </details>

            <div class="row">
              <button class="secondary" @click="account(a)">
                <Pencil :size="14" />Editar
              </button>
              <button class="secondary" @click="remove(a.id)">
                <Trash2 :size="14" />Eliminar
              </button>
            </div>
          </article>
          <p v-if="!visibleAccounts.length" class="empty">
            {{
              searchActive
                ? "No hay cuentas que coincidan."
                : "Aún no hay cuentas en esta sección."
            }}
          </p>
        </template>
      </template>

      <div v-if="seconds" role="status" class="cliptime">
        Limpieza del portapapeles en {{ seconds }} s
        <progress :value="seconds" max="30" />
      </div>
      <small v-else role="status">{{ clipboardStatus }}</small>
    </template>

    <p v-if="error && !confirm && !form" role="alert">{{ error }}</p>

    <Overlay
      v-if="showHealth"
      title="Informe de salud de la bóveda"
      @close="showHealth = false"
    >
      <div class="health-grid">
        <div class="health-card">
          <h3>Repetidas ({{ healthReport.repeated.length }})</h3>
          <p v-if="!healthReport.repeated.length" class="muted">
            No hay contraseñas reutilizadas.
          </p>
          <ul v-else>
            <li v-for="a in healthReport.repeated" :key="'rep-' + a.id">
              <span>{{ a.title }} ({{ a.user || "sin usuario" }})</span>
              <button
                type="button"
                class="secondary"
                @click="
                  showHealth = false;
                  account(a);
                "
              >
                Editar
              </button>
            </li>
          </ul>
        </div>
        <div class="health-card">
          <h3>Débiles ({{ healthReport.weak.length }})</h3>
          <p v-if="!healthReport.weak.length" class="muted">
            Todas las contraseñas tienen fortaleza aceptable.
          </p>
          <ul v-else>
            <li v-for="a in healthReport.weak" :key="'weak-' + a.id">
              <span>{{ a.title }} ({{ evaluatePassword(a.password).label }})</span>
              <button
                type="button"
                class="secondary"
                @click="
                  showHealth = false;
                  account(a);
                "
              >
                Editar
              </button>
            </li>
          </ul>
        </div>
        <div class="health-card">
          <h3>Sin cambiar &gt; 12 meses ({{ healthReport.stale.length }})</h3>
          <p v-if="!healthReport.stale.length" class="muted">
            No hay cuentas antiguas pendientes de rotación.
          </p>
          <ul v-else>
            <li v-for="a in healthReport.stale" :key="'stale-' + a.id">
              <span>{{ a.title }}</span>
              <button
                type="button"
                class="secondary"
                @click="
                  showHealth = false;
                  account(a);
                "
              >
                Editar
              </button>
            </li>
          </ul>
        </div>
      </div>
      <footer>
        <button class="secondary" @click="showHealth = false">Cerrar</button>
      </footer>
    </Overlay>

    <Overlay
      v-if="showSettings"
      title="Seguridad de la bóveda"
      @close="!masterBusy && (showSettings = false)"
    >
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
      <hr class="sep" />
      <form @submit.prevent="submitMasterChange">
        <h3>Cambiar contraseña maestra</h3>
        <p class="muted" style="font-size: 12px">
          Último cambio: {{ lastMasterChange }}
        </p>
        <label
          >Contraseña actual
          <input
            v-model="currentMaster"
            type="password"
            required
            autocomplete="current-password"
          />
        </label>
        <label
          >Nueva contraseña maestra
          <input
            v-model="newMaster"
            type="password"
            required
            minlength="12"
            autocomplete="new-password"
          />
        </label>
        <PasswordMeter :password="newMaster" show-hints />
        <label
          >Confirmar nueva contraseña
          <input
            v-model="repeatMaster"
            type="password"
            required
            autocomplete="new-password"
          />
        </label>
        <p v-if="masterError" class="error" role="alert">{{ masterError }}</p>
        <footer>
          <button
            type="button"
            class="secondary"
            :disabled="masterBusy"
            @click="showSettings = false"
          >
            Cancelar
          </button>
          <button class="primary" :disabled="masterBusy">
            Cambiar contraseña
          </button>
        </footer>
      </form>
    </Overlay>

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
    >
      <form @submit.prevent="save">
        <template v-if="form.type === 'section'">
          <label
            >Nombre<input required v-model="form.fields.name" autofocus
          /></label>
          <label
            >Icono<select v-model="form.fields.icon">
              <option v-for="i in icons" :key="i">{{ i }}</option>
            </select></label
          >
        </template>
        <template v-else-if="form.type === 'account'">
          <label
            >Plataforma / Título<input
              required
              v-model="form.fields.title"
              autofocus
          /></label>
          <label
            >Usuario / Correo<input
              v-model="form.fields.user"
              autocomplete="off"
          /></label>
          <label
            >Contraseña<input
              type="password"
              required
              v-model="form.fields.password"
              autocomplete="new-password"
          /></label>
          <PasswordMeter :password="form.fields.password" show-hints />
          <details>
            <summary>Generador de contraseñas</summary>
            <label
              >Longitud<input
                type="number"
                min="12"
                max="128"
                v-model.number="length"
            /></label>
            <label class="checkbox"
              ><input type="checkbox" v-model="symbolsOn" />Incluir
              símbolos</label
            >
            <button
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
            >Secreto TOTP (base32 o otpauth://) <small>(opcional)</small>
            <input
              v-model="form.fields.totp"
              placeholder="JBSWY3DPEHPK3PXP o otpauth://totp/..."
              autocomplete="off"
            />
          </label>
          <label
            >URL opcional<input v-model="form.fields.url" type="url"
          /></label>
          <fieldset class="blockfields">
            <legend>Campos personalizados</legend>
            <div
              v-for="(cf, idx) in form.fields.fields"
              :key="idx"
              class="cf-editor"
            >
              <input v-model="cf.label" placeholder="Etiqueta" />
              <input
                v-model="cf.value"
                :type="cf.secret ? 'password' : 'text'"
                placeholder="Valor"
                autocomplete="off"
              />
              <label class="checkbox cf-secret">
                <input type="checkbox" v-model="cf.secret" />Secreto
              </label>
              <button
                type="button"
                class="iconbtn"
                aria-label="Quitar campo"
                @click="form.fields.fields.splice(idx, 1)"
              >
                <Trash2 :size="14" />
              </button>
            </div>
            <button
              type="button"
              class="secondary"
              @click="addField(form.fields.fields)"
            >
              <Plus :size="14" />Añadir campo
            </button>
          </fieldset>
          <label class="checkbox">
            <input type="checkbox" v-model="form.fields.favorite" />Marcar como
            favorita
          </label>
          <label
            >Notas / Códigos de respaldo<textarea v-model="form.fields.notes"
          /></label>
        </template>
        <LinkFields v-else :draft="form.fields" />
        <p role="alert" class="error">{{ error }}</p>
        <footer>
          <button type="button" class="secondary" @click="form = undefined">
            Cancelar
          </button>
          <button class="primary" :disabled="busy">Guardar</button>
        </footer>
      </form>
    </Overlay>
    <Overlay v-if="confirm" :title="confirm.title" @close="confirm = undefined">
      <p>{{ confirm.text }}</p>
      <p role="alert" class="error">{{ error }}</p>
      <footer>
        <button class="secondary" @click="confirm = undefined">Cancelar</button>
        <button class="primary" :disabled="busy" @click="run(confirm.run)">
          Confirmar
        </button>
      </footer>
    </Overlay>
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
.vault-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}
.health-badge {
  background: #ef4444;
  color: #fff;
  border-radius: 99px;
  padding: 1px 6px;
  font-size: 11px;
  font-weight: 700;
}
.vault-toolbar {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 16px;
}
.vault-search {
  flex: 1;
  min-width: 200px;
  margin-top: 0;
}
.fav-active {
  border-color: #edc77f;
  color: #edc77f;
}
.acc-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}
.secretline {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  background: #101218;
  padding: 10px;
  border-radius: 8px;
  margin-top: 8px;
}
.secretline code {
  margin-right: auto;
  overflow-wrap: anywhere;
}
.custom-fields {
  margin-top: 8px;
}
.cf-label {
  font-size: 12px;
  color: var(--sub);
  font-family: var(--mono);
}
.history-list {
  margin-top: 8px;
}
.cf-editor {
  display: grid;
  grid-template-columns: 1fr 1fr auto auto;
  gap: 6px;
  align-items: center;
  margin-bottom: 8px;
}
.cf-editor input:not([type="checkbox"]) {
  background: #0e1115;
  border: 1px solid #343a44;
  border-radius: 7px;
  padding: 6px 8px;
  font-size: 13px;
  min-width: 0;
}
.cf-secret {
  margin: 0;
  font-size: 12px;
}
.health-grid {
  display: grid;
  gap: 12px;
}
.health-card {
  background: #0e1115;
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 12px;
}
.health-card ul {
  list-style: none;
  padding: 0;
  margin: 8px 0 0;
  display: grid;
  gap: 8px;
}
.health-card li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.sep {
  border: 0;
  border-top: 1px solid var(--line);
  margin: 18px 0;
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
@media (max-width: 560px) {
  .cf-editor {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
