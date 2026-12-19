<script setup lang="ts">
import { computed } from "vue";
import { evaluatePassword } from "../../utils/passwordStrength";
const props = defineProps<{ password: string; showHints?: boolean }>();
const result = computed(() => evaluatePassword(props.password));
</script>
<template>
  <div v-if="password" class="pw-meter" aria-live="polite">
    <div class="pw-bar-track">
      <div
        class="pw-bar-fill"
        :style="{ width: result.percent + '%', background: result.color }"
      />
    </div>
    <div class="pw-meta">
      <span :style="{ color: result.color }">{{ result.label }}</span>
      <small v-if="showHints && result.hints.length">{{
        result.hints.join(" · ")
      }}</small>
    </div>
  </div>
</template>
<style scoped>
.pw-meter {
  margin: -4px 0 12px;
}
.pw-bar-track {
  height: 5px;
  background: #232732;
  border-radius: 99px;
  overflow: hidden;
}
.pw-bar-fill {
  height: 100%;
  transition: width 0.2s, background 0.2s;
}
.pw-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
  margin-top: 4px;
}
.pw-meta small {
  color: var(--sub);
}
</style>
