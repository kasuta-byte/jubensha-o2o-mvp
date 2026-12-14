import { createSSRApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
// #ifndef APP-PLUS-NVUE
import { installDisplay } from "./lib/display-preferences";
// #endif

export function createApp() {
  const app = createSSRApp(App);
  app.use(createPinia());
  // #ifndef APP-PLUS-NVUE
  installDisplay(app);
  // #endif
  return { app };
}
