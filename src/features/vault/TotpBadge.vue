<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch, computed } from "vue";
import { Copy, ShieldCheck } from "lucide-vue-next";
import { generateTotp } from "../../utils/totp";
import { copySecret } from "./clipboard";

const props = defineProps<{ secret: string }>();
const emit = defineEmits<{ notice: [msg: string] }>();

const code = ref("------");
const remaining = ref(30);
const period = ref(30);
const invalid = ref(false);
let timer: ReturnType<typeof setInterval> | undefined;

const formatted = computed(() => {
  if (invalid.value) return "TOTP inválido";
  if (code.value.length === 6)
    return code.value.slice(0, 3) + " " + code.value.slice(3);
  return code.value;
});

async function refresh() {
  try {
    const res = await generateTotp(props.secret);
    code.value = res.code;
    remaining.value = res.remaining;
    period.value = res.period;
    invalid.value = false;
  } catch {
    invalid.value = true;
    code.value = "------";
  }
}

async function copyCode() {
  if (invalid.value) return;
  try {
    await copySecret(code.value);
    emit("notice", "Código 2FA copiado");
  } catch {
    emit("notice", "No se pudo copiar el código 2FA.");
  }
}

onMounted(() => {
  void refresh();
  timer = setInterval(refresh, 1000);
});
onBeforeUnmount(() => clearInterval(timer));
watch(() => props.secret, refresh);
</script>
<template>
  <div class="totp-box">
    <ShieldCheck :size="15" />
    <span class="totp-label">2FA</span>
    <code class="totp-code">{{ formatted }}</code>
    <span v-if="!invalid" class="totp-timer">{{ remaining }}s</span>
    <button
      v-if="!invalid"
      type="button"
      class="iconbtn"
      aria-label="Copiar código 2FA"
      @click="copyCode"
    >
      <Copy :size="15" />
    </button>
    <progress
      v-if="!invalid"
      class="totp-progress"
      :value="remaining"
      :max="period"
    />
  </div>
</template>
<style scoped>
.totp-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  background: #101218;
  border: 1px solid #2b273a;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 13px;
}
.totp-label {
  color: var(--sub);
  font-size: 11px;
  font-family: var(--mono);
}
.totp-code {
  font-family: var(--mono);
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 1px;
  margin-right: auto;
  color: #c7b7ff;
}
.totp-timer {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--sub);
}
.totp-progress {
  width: 100%;
  height: 3px;
  accent-color: #b6a4fb;
}
</style>
