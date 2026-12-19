<script setup lang="ts">
import { ref } from "vue";
import { X, Plus } from "lucide-vue-next";

const props = defineProps<{ modelValue: string[]; placeholder?: string }>();
const emit = defineEmits<{ "update:modelValue": [tags: string[]] }>();

const input = ref("");

function addTag() {
  const parts = input.value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return;
  const next = Array.from(new Set([...props.modelValue, ...parts]));
  emit("update:modelValue", next);
  input.value = "";
}

function removeTag(tag: string) {
  emit(
    "update:modelValue",
    props.modelValue.filter((t) => t !== tag),
  );
}

function onKey(e: KeyboardEvent) {
  if (e.key === "Enter" || e.key === ",") {
    e.preventDefault();
    addTag();
  } else if (e.key === "Backspace" && !input.value && props.modelValue.length) {
    removeTag(props.modelValue[props.modelValue.length - 1]);
  }
}
</script>
<template>
  <div class="tags-editor">
    <div v-if="modelValue.length" class="tag-chips">
      <span v-for="t in modelValue" :key="t" class="tag-chip">
        #{{ t }}
        <button
          type="button"
          class="chip-x"
          :aria-label="'Quitar etiqueta ' + t"
          @click="removeTag(t)"
        >
          <X :size="12" />
        </button>
      </span>
    </div>
    <div class="tag-input-row">
      <input
        v-model="input"
        type="text"
        :placeholder="placeholder || 'Añadir etiqueta y pulsar Enter…'"
        @keydown="onKey"
      />
      <button type="button" class="secondary" @click="addTag">
        <Plus :size="14" />Añadir
      </button>
    </div>
  </div>
</template>
<style scoped>
.tags-editor {
  display: grid;
  gap: 8px;
  margin-top: 6px;
}
.tag-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #172320;
  color: var(--accent);
  border: 1px solid #2b453b;
  border-radius: 99px;
  padding: 2px 8px;
  font-size: 12px;
  font-family: var(--mono);
}
.chip-x {
  padding: 0;
  color: inherit;
  opacity: 0.75;
}
.chip-x:hover {
  opacity: 1;
}
.tag-input-row {
  display: flex;
  gap: 6px;
  align-items: center;
}
.tag-input-row input {
  flex: 1;
  min-width: 0;
  margin-top: 0 !important;
  background: #0e1115;
  border: 1px solid #343a44;
  border-radius: 7px;
  padding: 8px 10px;
  font-size: 13px;
}
</style>
