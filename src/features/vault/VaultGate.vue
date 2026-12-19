<script setup lang="ts">
import { ref, onMounted } from "vue";
import { ShieldCheck, Fingerprint, KeyRound } from "lucide-vue-next";
import { vault } from "../../data/storage";
import { authenticate, bioStatus } from "./session";
import PasswordMeter from "../../components/ui/PasswordMeter.vue";
const password = ref(""),
  repeat = ref(""),
  error = ref(""),
  busy = ref(false),
  enroll = ref(false);
const bio = ref({ available: false, enrolled: false });
onMounted(async () => {
  try {
    bio.value = await bioStatus();
  } catch {
    /* Master unlock remains available. */
  }
});
async function unlock(mode: "master" | "biometric") {
  if (busy.value) return;
  error.value = "";
  if (!vault.value && password.value !== repeat.value) {
    error.value = "Las contraseñas no coinciden.";
    return;
  }
  busy.value = true;
  try {
    await authenticate(password.value, mode, enroll.value);
  } catch {
    error.value =
      "No se pudo desbloquear. Revisa la contraseña o usa el método principal.";
  } finally {
    password.value = "";
    repeat.value = "";
    busy.value = false;
  }
}
</script>
<template>
  <section class="vaultgate settings">
    <span class="vaulticon"><ShieldCheck /></span>
    <h2>
      {{ vault ? "Desbloquear con clave maestra" : "Crear contraseña maestra" }}
    </h2>
    <p>
      {{
        vault
          ? "Desbloquea este espacio en tu dispositivo."
          : "Guarda la clave en un lugar seguro. El cifrado es local y no hay recuperación por correo."
      }}
    </p>
    <form @submit.prevent="unlock('master')">
      <label
        >Contraseña maestra<input
          type="password"
          v-model="password"
          :autocomplete="vault ? 'current-password' : 'new-password'"
          :minlength="vault ? 1 : 12"
          required
          autofocus /></label
      ><PasswordMeter v-if="!vault" :password="password" show-hints /><label v-if="!vault"
        >Confirmar contraseña<input
          v-model="repeat"
          type="password"
          autocomplete="new-password"
          required /></label
      ><small v-if="!vault">Usa al menos 12 caracteres.</small
      ><label v-if="bio.available && !bio.enrolled" class="checkbox"
        ><input type="checkbox" v-model="enroll" />Activar biometría en este
        dispositivo</label
      >
      <p v-if="error" role="alert">{{ error }}</p>
      <footer>
        <button class="primary" :disabled="busy">
          <KeyRound :size="16" />{{
            vault ? "Desbloquear" : "Crear bóveda"
          }}</button
        ><button
          v-if="bio.enrolled && bio.available"
          class="secondary"
          type="button"
          :disabled="busy"
          @click="unlock('biometric')"
        >
          <Fingerprint />Usar biometría
        </button>
      </footer>
    </form>
  </section>
</template>
