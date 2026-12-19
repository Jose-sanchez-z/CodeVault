import { createApp } from "vue";
import { Capacitor } from "@capacitor/core";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/fira-code/400.css";
import "@fontsource/fira-code/600.css";
import "./styles/base.css";
import App from "./App.vue";
import { router } from "./router";
createApp(App).use(router).mount("#app");
if (
  import.meta.env.PROD &&
  !Capacitor.isNativePlatform() &&
  "serviceWorker" in navigator
)
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("/sw.js"),
  );
