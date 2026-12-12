import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The developer's practice password, as kept in apps/api/.env (10 Dec 2026, the developer: "the auto
 *  fill, make it what password in .env is"): SAMPLE_PASSWORD, else SEED_PASSWORD. Only the dev server
 *  hands it to the sign-in's account picker; a build never has it. */
function practicePassword(): string | null {
  const file = join(import.meta.dirname, "..", "api", ".env");
  if (!existsSync(file)) return null;
  const keys: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const found = line.match(/^\s*(SAMPLE_PASSWORD|SEED_PASSWORD)\s*=\s*(.*?)\s*$/);
    if (found?.[1] && found[2]) keys[found[1]] = found[2].replace(/^["']|["']$/g, "");
  }
  return keys.SAMPLE_PASSWORD || keys.SEED_PASSWORD || null;
}

// On a developer's computer the web app asks its own address for /api and Vite passes it on
// to the API, so the sign-in cookie is first-party exactly as it is online. `--mode demo` (pnpm
// dev:demo) is the demo company beside it: web on :5181, its API on :4101 (.data/demo).
export default defineConfig(({ mode, command }) => {
  const demo = mode === "demo";
  const api = process.env.API_URL ?? (demo ? "http://localhost:4101" : "http://localhost:4100");
  const password = command === "serve" && !demo ? practicePassword() : null;
  return {
    plugins: [react(), tailwindcss()],
    // The account picker fills this password in (dev-user-picker.tsx); else VITE_DEV_LOGIN as before.
    ...(password ? { define: { "import.meta.env.VITE_DEV_LOGIN": JSON.stringify(password) } } : {}),
    server: {
      port: demo ? 5181 : 5180,
      strictPort: true,
      // /webhooks too: Meta and the websites call the address the web app is on.
      proxy: { "/api": api, "/webhooks": api },
    },
  };
});
