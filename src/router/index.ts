import { createRouter, createWebHashHistory } from "vue-router";
const view = { render: () => null };
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", redirect: "/codigos" },
    { path: "/codigos/:collection?/:item?", name: "codes", component: view },
    { path: "/links/:collection?", name: "links", component: view },
    { path: "/estudio", name: "study", component: view },
    { path: "/boveda", name: "vault", component: view },
    { path: "/archivados", name: "archive", component: view },
    { path: "/ajustes", name: "settings", component: view },
    { path: "/:pathMatch(.*)*", redirect: "/codigos" },
  ],
});
