// `npm run all` (development only): the database if it is a local Postgres that isn't running,
// then the API and the web app in this one window, their lines marked [api] and [web].
// Ctrl+C stops all of it (and the database, if this started it).
// `npm run practice` is the same, then fills the central sign-in's data once the API is up
// (scripts/practice-fill.mjs; the practice copy on this computer only).
//
// Reads apps/api/.env: PORT (the API's, default 4100), DATABASE_URL, and two of its own:
//   DEV_PGDATA  the local Postgres folder to start (e.g. C:/Users/me/v2-data/pg); left out, no database is started
//   WEB_PORT    the web app's port (default 5180)

import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fillPractice } from "./practice-fill.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";

const env = {};
// --env <file>: another settings file (npm run practice:live uses apps/api/.env.live-copy).
const envAt = process.argv.indexOf("--env");
const envFile = envAt > -1 ? join(root, process.argv[envAt + 1]) : join(root, "apps/api/.env");
if (!existsSync(envFile)) {
  console.error(`No ${envFile}.${envAt > -1 ? " Make the live copy first: npm run live-copy" : ""}`);
  process.exit(1);
}
if (existsSync(envFile))
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
const apiPort = env.PORT || "4100";
const webPort = env.WEB_PORT || "5180";

const open = (port, host = "localhost") =>
  new Promise((done) => {
    const socket = connect({ port: Number(port), host }, () => (socket.destroy(), done(true)));
    socket.on("error", () => done(false));
  });

for (const [what, port] of [["API", apiPort], ["web app", webPort]])
  if (await open(port)) {
    console.error(`Port ${port} is already in use (the ${what}'s). Stop what runs there first.`);
    process.exit(1);
  }

// The database.
let pgStarted = null;
const db = env.DATABASE_URL ? new URL(env.DATABASE_URL) : null;
if (db && env.DEV_PGDATA && ["localhost", "127.0.0.1"].includes(db.hostname)) {
  const dbPort = db.port || "5432";
  if (await open(dbPort)) console.log(`[db]  already running on ${dbPort}`);
  else {
    const scoop = join(homedir(), "scoop/apps/postgresql/current/bin", win ? "pg_ctl.exe" : "pg_ctl");
    const pgCtl = existsSync(scoop) ? scoop : "pg_ctl";
    console.log(`[db]  starting Postgres on ${dbPort}…`);
    execFileSync(
      pgCtl,
      ["-D", env.DEV_PGDATA, "-o", `-p ${dbPort} -c listen_addresses=localhost`, "-l", join(dirname(env.DEV_PGDATA), "pg.log"), "-w", "start"],
      { stdio: "ignore" },
    );
    pgStarted = { pgCtl, data: env.DEV_PGDATA };
    console.log("[db]  ready");
  }
}

// The API and the web app.
const children = [];
function run(tag, color, args, extra = {}) {
  const child = spawn("pnpm", args, { cwd: root, shell: win, env: { ...process.env, FORCE_COLOR: "1", ...extra } });
  const mark = `\x1b[${color}m[${tag}]\x1b[0m `;
  for (const stream of [child.stdout, child.stderr]) {
    let rest = "";
    stream.on("data", (chunk) => {
      const lines = (rest + chunk).split(/\r?\n/);
      rest = lines.pop() ?? "";
      for (const line of lines) process.stdout.write(mark + line + "\n");
    });
  }
  child.on("exit", (code) => {
    if (!stopping) {
      console.log(`${mark}stopped (${code ?? "killed"}); stopping the rest.`);
      stop();
    }
  });
  children.push(child);
}

// The API reads apps/api/.env itself; with --env, these settings win over it.
run("api", "36", ["--filter", "@2mg/api", "dev"], envAt > -1 ? env : {});
run("web", "35", ["--filter", "@2mg/web", "exec", "vite", "--port", webPort, "--strictPort"], { API_URL: `http://localhost:${apiPort}` });
if (process.argv.includes("--fill")) {
  (async () => {
    const until = Date.now() + 180_000;
    while (!(await open(apiPort))) {
      if (stopping || Date.now() > until) return console.log("[fill] the API didn't come up: nothing filled");
      await new Promise((done) => setTimeout(done, 1000));
    }
    const say = (line) => console.log(`\x1b[33m[fill]\x1b[0m ${line}`);
    try {
      fillPractice(root, env, say);
    } catch (error) {
      say(`stopped: ${String(error?.stderr || error?.message || error).trim().split(/\r?\n/).slice(-3).join(" ")}`);
    }
  })();
}
console.log(`\nWeb app:  http://localhost:${webPort}\nControl:  http://localhost:${webPort}/control\nAPI:      http://localhost:${apiPort}\nCtrl+C stops everything.\n`);

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    try {
      if (win) execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      else child.kill("SIGTERM");
    } catch {}
  }
  if (pgStarted) {
    console.log("[db]  stopping Postgres");
    try {
      execFileSync(pgStarted.pgCtl, ["-D", pgStarted.data, "stop"], { stdio: "ignore" });
    } catch {}
  }
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
