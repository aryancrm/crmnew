// `npm run live-copy -- --container <id>`: one.bishnoi.ai's databases copied down to this computer,
// to look at and rehearse on before anything is done online. Live is only READ: each database is
// dumped (pg_dump, one snapshot, read-only) through the server's SSH, nothing is written there.
//
// The copy is its own Postgres here (~/v2-data/live-pg on port 55441), apart from the practice copy
// (55440), so neither touches the other. On the way in it is made safe: every channel's secret is
// replaced and the channel switched off (the copy can't post, message or mail as the company), and
// nobody stays signed in. Then a short review is printed: companies, people, sign-in names used twice.
//
// After it: `npm run practice:live` starts the API and web app on the copy (the app's migrations run on
// it, then the central sign-in is filled in, exactly as on the practice copy).
//
//   npm run live-copy                               lists the server's Postgres containers, to pick one
//   npm run live-copy -- --container <id>           copy every database of that container
//   options: --ssh <host> (default bishnoi-server, from ~/.ssh/config), --replace (a copy already here
//            is thrown away first), --split (GPI's people into their own database), --home <db> (the 2MG database, if it can't be told on its own)
//
// The dumps hold real people's data and password hashes: they stay in ~/v2-data, outside the repo.

import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
	createReadStream,
	createWriteStream,
	existsSync,
	mkdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";
const arg = (name) => {
	const at = process.argv.indexOf(`--${name}`);
	return at > -1 ? process.argv[at + 1] : undefined;
};
const ssh = arg("ssh") ?? process.env.LIVE_SSH ?? "bishnoi-server";
const container = arg("container") ?? process.env.LIVE_PG_CONTAINER;
const replace = process.argv.includes("--replace");
// --split (6 Dec): each company's people in its own database, the new structure: GPI's employees
// move out of 2MG's database into Getmeds' (scripts/align-companies.ts --copy --by-id: each person's company is their Employee ID, 2MG-… or GPI-…).
const split = process.argv.includes("--split");
const PORT = "55441";
const USER = "v2dev";
const data = join(homedir(), "v2-data");
const pgData = join(data, "live-pg");
const say = (line) => console.log(line);
const stop = (line) => {
	console.error(`\nStopped: ${line}`);
	process.exit(1);
};

if (!/^[A-Za-z0-9_.@-]+$/.test(ssh))
	stop("--ssh: a host name from ~/.ssh/config, like bishnoi-server.");
const remote = (command) =>
	execFileSync("ssh", [ssh, command], {
		encoding: "utf8",
		stdio: ["inherit", "pipe", "inherit"],
	});

// 1. Which container: listed, never guessed.
if (!container) {
	say(`Apps on ${ssh} (read only, nothing changes):\n`);
	say(
		remote(
			// Each app and the database container it uses (the host part of its DATABASE_URL, no password).
			`for c in $(docker ps -q); do a=$(docker inspect -f '{{index .Config.Labels "coolify.resourceName"}}' $c); h=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' $c | sed -n 's#^DATABASE_URL=[a-z]*://[^@]*@##p' | cut -d: -f1 | cut -d/ -f1); [ -n "$h" ] && echo "app $a  ->  database container $h"; done; true`,
		).trim() || "(none found)",
	);
	say(
		"\nTake the database container of new-one-bishnoi-system-api (one.bishnoi.ai) and run again:\n  npm run live-copy -- --container <it>",
	);
	process.exit(0);
}
if (!/^[A-Za-z0-9_.-]+$/.test(container))
	stop("--container: the container's ID or name, as listed.");

// 2. The local tools.
const bin = join(homedir(), "scoop/apps/postgresql/current/bin");
const tool = (name) =>
	existsSync(join(bin, `${name}${win ? ".exe" : ""}`))
		? join(bin, `${name}${win ? ".exe" : ""}`)
		: name;
const open = (port) =>
	new Promise((done) => {
		const socket = connect({ port: Number(port), host: "localhost" }, () => {
			socket.destroy();
			done(true);
		});
		socket.on("error", () => done(false));
	});
const psql = (database, args) =>
	execFileSync(
		tool("psql"),
		[
			"-X",
			"-h",
			"localhost",
			"-p",
			PORT,
			"-U",
			USER,
			"-d",
			database,
			"-v",
			"ON_ERROR_STOP=1",
			...args,
		],
		{ encoding: "utf8" },
	);

if (existsSync(pgData) && !replace)
	stop(
		`a live copy is already here (${pgData}). Add --replace to throw it away and copy again.`,
	);

// 3. The dumps (live: read only).
const inLive = (sqlText) =>
	remote(
		`docker exec ${container} sh -c 'psql -X -U "$POSTGRES_USER" -d postgres -Atc "${sqlText}"'`,
	);
say(`Reading the list of databases on ${ssh} / ${container}…`);
const databases = inLive(
	"select datname from pg_database where not datistemplate order by 1",
)
	.trim()
	.split(/\r?\n/)
	.filter(Boolean);
for (const name of databases)
	if (!/^[a-z0-9_]+$/.test(name))
		stop(`a database name this script doesn't expect: ${name}`);
say(`  ${databases.join(", ")}`);

const stamp = new Date()
	.toISOString()
	.slice(0, 16)
	.replace(/[-:]/g, "")
	.replace("T", "-");
const folder = join(data, "live-copy", stamp);
mkdirSync(folder, { recursive: true });
const sums = [];
for (const name of databases) {
	const file = join(folder, `${name}.dump`);
	process.stdout.write(`Dumping ${name}… `);
	await new Promise((done, fail) => {
		const child = spawn(
			"ssh",
			[
				ssh,
				`docker exec ${container} sh -c 'pg_dump -U "$POSTGRES_USER" -d "$1" -Fc --no-owner --no-privileges' _ ${name}`,
			],
			{
				stdio: ["inherit", "pipe", "inherit"],
			},
		);
		const out = createWriteStream(file);
		child.stdout.pipe(out);
		// Both: ssh ended well, and the file is fully written (either can come first).
		Promise.all([
			new Promise((ended) => child.on("exit", ended)),
			new Promise((closed) => out.on("close", closed)),
		]).then(([code]) =>
			code === 0
				? done()
				: fail(new Error(`pg_dump of ${name} ended with ${code}`)),
		);
	}).catch((error) => stop(error.message));
	const sha = await new Promise((done) => {
		const hash = createHash("sha256");
		createReadStream(file)
			.on("data", (chunk) => hash.update(chunk))
			.on("end", () => done(hash.digest("hex")));
	});
	sums.push(`${sha}  ${name}.dump`);
	say("done");
}
writeFileSync(join(folder, "SHA256SUMS"), `${sums.join("\n")}\n`);
say(`Dumps kept in ${folder}`);

// 4. Its own Postgres here.
if (await open(PORT)) {
	if (!replace) stop(`something already listens on ${PORT}. Stop it first.`);
	try {
		execFileSync(tool("pg_ctl"), ["-D", pgData, "stop", "-m", "fast"], {
			stdio: "ignore",
		});
	} catch {}
}
if (existsSync(pgData)) rmSync(pgData, { recursive: true, force: true });
say("Making the local Postgres for the copy…");
execFileSync(
	tool("initdb"),
	["-D", pgData, "-U", USER, "-A", "trust", "-E", "UTF8", "--no-locale"],
	{ stdio: "ignore" },
);
execFileSync(
	tool("pg_ctl"),
	[
		"-D",
		pgData,
		"-o",
		`-p ${PORT} -c listen_addresses=localhost`,
		"-l",
		join(data, "live-pg.log"),
		"-w",
		"start",
	],
	{ stdio: "ignore" },
);

const problems = [];
for (const name of databases) {
	if (name !== "postgres") psql("postgres", ["-qc", `create database ${name}`]);
	try {
		execFileSync(
			tool("pg_restore"),
			[
				"-h",
				"localhost",
				"-p",
				PORT,
				"-U",
				USER,
				"-d",
				name,
				"--no-owner",
				"--no-privileges",
				join(folder, `${name}.dump`),
			],
			{
				encoding: "utf8",
				stdio: ["ignore", "pipe", "pipe"],
			},
		);
		say(`  ${name}: restored`);
	} catch (error) {
		const lines = String(error.stderr || error.message)
			.trim()
			.split(/\r?\n/);
		problems.push(`${name}: ${lines.slice(-3).join(" / ")}`);
		say(`  ${name}: restored with warnings (listed at the end)`);
	}
}

// 5. Made safe: it can't act for the company, and nobody stays signed in.
const has = (database, table) =>
	psql(database, [
		"-Atc",
		`select to_regclass('public.${table}') is not null`,
	]).trim() === "t";
const column = (database, table, name) =>
	psql(database, [
		"-Atc",
		`select count(*) from information_schema.columns where table_schema = 'public' and table_name = '${table}' and column_name = '${name}'`,
	]).trim() === "1";
for (const name of databases) {
	if (has(name, "channel_account"))
		psql(name, [
			"-qc",
			`update channel_account set secret = 'live copy: connect again'${column(name, "channel_account", "active") ? ", active = false" : ""}`,
		]);
	for (const table of ["session", "points_session", "control_session"])
		if (has(name, table)) psql(name, ["-qc", `delete from ${table}`]);
}
say(
	"Made safe: channels switched off, their secrets replaced, every sign-in ended.",
);

// 6. The review.
const control = databases.includes("bishnoi_control")
	? "bishnoi_control"
	: null;
const companies = control
	? psql(control, [
			"-Atc",
			"select code || '|' || name || '|' || coalesce(database, '') from company order by id",
		])
			.trim()
			.split(/\r?\n/)
			.filter(Boolean)
			.map((line) => {
				const [code, name, database] = line.split("|");
				return { code, name, database };
			})
	: [];
const withPeople = databases.filter(
	(name) => name !== control && has(name, "person"),
);
const named = new Set(companies.map((one) => one.database).filter(Boolean));
const homes = withPeople.filter((name) => !named.has(name));
const home = arg("home") ?? (homes.length === 1 ? homes[0] : undefined);
if (!home)
	stop(
		`can't tell which database is 2MG's (${homes.join(", ") || "none"}). Run again with --home <database>.`,
	);

say("\n=== Review of the live copy ===");
for (const one of companies.length
	? companies
	: [{ code: "-", name: "(no control list)", database: "" }]) {
	const database = one.database || home;
	if (!databases.includes(database)) {
		say(
			`\n${one.code} ${one.name}: its database ${database} isn't on the server`,
		);
		continue;
	}
	if (!has(database, "person")) {
		say(`\n${one.code} ${one.name} (${database}): no people table yet`);
		continue;
	}
	const [people, active, noEmail] = psql(database, [
		"-Atc",
		"select count(*) || '|' || count(*) filter (where active) || '|' || count(*) filter (where coalesce(btrim(email), '') = '') from person",
	])
		.trim()
		.split("|");
	say(
		`\n${one.code} ${one.name} (${database}): ${people} people, ${active} active, ${noEmail} without an email`,
	);
	const twice = psql(database, [
		"-Atc",
		"select lower(btrim(email)) || ' (' || count(*) || ')' from person where active and coalesce(btrim(email), '') <> '' group by lower(btrim(email)) having count(*) > 1 order by 1",
	]).trim();
	if (twice)
		say(
			`  emails used by more than one active person (to settle before sign-in moves):\n    ${twice.split(/\r?\n/).join("\n    ")}`,
		);
	for (const [table, word] of [
		["sales_order", "orders"],
		["customer", "customers"],
		["lead", "leads"],
	])
		if (has(database, table))
			say(
				`  ${word}: ${psql(database, ["-Atc", `select count(*) from ${table}`]).trim()}`,
			);
}
if (problems.length)
	say(
		`\nRestore warnings (usually harmless, e.g. an extension comment):\n  ${problems.join("\n  ")}`,
	);

// 7. The settings to run the app on the copy.
const envFile = join(root, "apps/api/.env.live-copy");
writeFileSync(
	envFile,
	[
		"# The live copy on this computer (scripts/live-copy.mjs). Local only; git ignores this file.",
		`DATABASE_URL=postgres://${USER}@localhost:${PORT}/${home}`,
		"PORT=4200",
		"WEB_URL=http://localhost:5280",
		"COMPANIES=on",
		"# No demo people in the copy, and no channel work (posting, mail) from it.",
		"SEED_DEMO=0",
		"CHANNEL_JOBS=off",
		"",
		`DEV_PGDATA=${pgData.replaceAll("\\", "/")}`,
		"WEB_PORT=5280",
		"",
	].join("\n"),
);
if (split) {
	say("\nSplitting the companies (GPI's people into Getmeds' own database)…");
	const out = execFileSync(
		"npx",
		[
			"tsx",
			"scripts/align-companies.ts",
			"--by-id",
			"--customers",
			"--copy",
			"--apply",
		],
		{
			cwd: join(root, "apps/api"),
			shell: win,
			encoding: "utf8",
			env: {
				...process.env,
				DATABASE_URL: `postgres://${USER}@localhost:${PORT}/${home}`,
			},
			maxBuffer: 64 * 1024 * 1024,
		},
	);
	writeFileSync(join(folder, "split.log"), out);
	const lines = out.split(/\r?\n/);
	say(
		lines
			.filter((line) =>
				/data checks after|in both companies|keep their 2MG|reports to no one|customers copied|still sits/.test(
					line,
				),
			)
			.join("\n"),
	);
	say(
		`  the whole list (who moved, what to look at): ${join(folder, "split.log")}`,
	);
}
execFileSync(tool("pg_ctl"), ["-D", pgData, "stop", "-m", "fast"], {
	stdio: "ignore",
});
say(
	`\nDone. Nothing was changed on live.\nNext: npm run practice:live   (stop npm run practice first: same ports 4200 / 5280)`,
);
