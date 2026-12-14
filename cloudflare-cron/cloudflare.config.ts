import { bindings, defineConfig, triggers } from "@cloudflare/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "mentoria-gcp-cron",
    compatibilityDate: "2026-12-01",
    entrypoint,
    triggers: [triggers.scheduled({ schedule: "0 9 * * *" })],
    env: {
      APP_URL: bindings.text("https://mentoriagcp.com.br"),
    },
  },
});
