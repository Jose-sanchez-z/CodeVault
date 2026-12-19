<script setup lang="ts">
import {
  Braces,
  Link2,
  LockKeyhole,
  Archive,
  Settings2,
  HardDrive,
  Layers3,
  Brain,
} from "lucide-vue-next";
defineProps<{ active: string }>();
defineEmits<{ go: [page: string] }>();
const items = [
  ["codes", "Códigos", Braces],
  ["links", "Links", Link2],
  ["study", "Estudio", Brain],
  ["vault", "Bóveda de Contraseñas", LockKeyhole],
  ["archive", "Archivados", Archive],
  ["settings", "Respaldo y ajustes", Settings2],
] as const;
</script>
<template>
  <div class="navcontent">
    <div class="brand">
      <span class="logo"><Layers3 /></span>Code<span>Vault</span>
    </div>
    <p class="navlabel">ESPACIO DE TRABAJO</p>
    <nav>
      <button
        v-for="[key, label, icon] in items"
        :key="key"
        :class="{ selected: active === key, divide: key === 'archive' }"
        @click="$emit('go', key)"
      >
        <component :is="icon" :size="18" />{{ label }}
      </button>
    </nav>
    <div class="local">
      <HardDrive :size="18" /><span
        >Almacenamiento local<small><i /> Modo sin conexión</small></span
      >
    </div>
  </div>
</template>
