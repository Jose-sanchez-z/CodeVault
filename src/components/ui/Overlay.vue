<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { X } from "lucide-vue-next";
defineProps<{ title: string; drawer?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
const previous = document.activeElement as HTMLElement | null;
onMounted(() => dialog.value?.showModal());
onUnmounted(() => previous?.focus());
</script>
<template>
  <dialog
    ref="dialog"
    :aria-label="title"
    :class="{ drawer }"
    @cancel.prevent="emit('close')"
    @click="$event.target === dialog && emit('close')"
  >
    <div class="modalinner">
      <header>
        <h2>{{ title }}</h2>
        <button class="iconbtn" aria-label="Cerrar" @click="emit('close')">
          <X :size="19" />
        </button>
      </header>
      <slot />
    </div>
  </dialog>
</template>
