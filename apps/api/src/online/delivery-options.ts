// Delivery options (19 Dec 2026, Aryan: "complete integration of the online website"): the list
// the website's checkout offers, kept here by the Admin (Channels → Delivery options) and sent to
// every website with a stock link, signed with its secret, the whole list each time it changes
// (the website's /api/crm/delivery, the old CRM's call: `delivery.options`, money in pesos). Until
// the list has an option switched on, nothing is sent and the website keeps its own one charge.
// The website sends back the option the customer chose with each order (web_order.delivery).

import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import type { Runner } from "../inventory/service";
import type { DeliveryArea, DeliveryOption, DeliveryOptionsPage, Me } from "../types";
import { CHANNEL_ROLES } from "./messenger";
import { unseal } from "./secrets";
import { allowedUrl, postToWebsite } from "./websites";

export const DELIVERY_AREAS: readonly DeliveryArea[] = ["metro_manila", "outside_metro_manila"];
export const DELIVERY_AREA_LABEL: Record<DeliveryArea, string> = {
  metro_manila: "Metro Manila",
  outside_metro_manila: "Outside Metro Manila",
};

/** Every option, the ones switched off too, in the list's order. */
export async function deliveryOptions(db: Runner): Promise<DeliveryOption[]> {
  return rows<DeliveryOption>(
    db,
    sql`select id::int as id, code, name, description, fee::bigint::float8 as fee, free_above::int as "freeAbove",
        areas, active, sort::int as sort
      from delivery_option order by sort, id`,
  );
}

/** The Admin's page: the list and what each website last took. */
export async function deliveryOptionsPage(db: Runner, me: Me): Promise<DeliveryOptionsPage> {
  allow(me, CHANNEL_ROLES, "see the delivery options");
  const sites = await rows<{ id: number; name: string; url: string | null; sentAt: string | null; error: string | null }>(
    db,
    sql`select id::int as id, name, config->>'catalogUrl' as url, config->>'deliverySentAt' as "sentAt",
        config->>'deliveryError' as error
      from channel_account where kind = 'website' and active order by id`,
  );
  return {
    options: await deliveryOptions(db),
    websites: sites.map((one) => ({
      id: one.id,
      name: one.name,
      // Sent with the stock link: a website without it gets no options.
      linked: Boolean(deliveryUrlOf(one.url)),
      sentAt: one.sentAt,
      error: one.error,
    })),
  };
}

export type DeliveryOptionInput = {
  id?: number | null;
  name: string;
  description?: string | null;
  fee: number;
  freeAbove?: number | null;
  areas: DeliveryArea[];
  active: boolean;
};

/** A code the website keeps for an option: its name in small letters, made unique. */
function codeOf(name: string, taken: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "delivery";
  let code = base;
  for (let n = 2; taken.has(code); n += 1) code = `${base}-${n}`;
  taken.add(code);
  return code;
}

/** Saves the whole list as the Admin left it (in its order); an option left out is switched off,
 *  never deleted. The websites get it a moment later. */
export async function saveDeliveryOptions(db: Database, me: Me, input: DeliveryOptionInput[]): Promise<DeliveryOption[]> {
  allow(me, CHANNEL_ROLES, "change the delivery options");
  const names = new Set<string>();
  for (const [index, one] of input.entries()) {
    const name = one.name.trim();
    const at = `options.${index}`;
    if (!name) throw new Refusal(400, "invalid", "Give each option a name.", `${at}.name`);
    if (names.has(name.toLowerCase()))
      throw new Refusal(400, "invalid", `"${name}" is in the list twice.`, `${at}.name`);
    names.add(name.toLowerCase());
    if (!Number.isInteger(one.fee) || one.fee < 0)
      throw new Refusal(400, "invalid", "The fee is an amount of ₱0 or more.", `${at}.fee`);
    if (one.freeAbove != null && (!Number.isInteger(one.freeAbove) || one.freeAbove <= 0))
      throw new Refusal(400, "invalid", "Free from an amount above ₱0, or leave it empty.", `${at}.freeAbove`);
    if (one.active && one.areas.length === 0)
      throw new Refusal(400, "invalid", `Pick where "${name}" delivers.`, `${at}.areas`);
  }
  await db.transaction(async (tx) => {
    const before = await deliveryOptions(tx);
    const taken = new Set(before.map((one) => one.code));
    const kept = new Set<number>();
    for (const [sort, one] of input.entries()) {
      const areas = DELIVERY_AREAS.filter((area) => one.areas.includes(area));
      const description = one.description?.trim() ? one.description.trim().slice(0, 300) : null;
      const known = one.id ? before.find((row) => row.id === one.id) : undefined;
      if (one.id && !known) throw new Refusal(404, "not_found", "That option is no longer in the list. Open the page again.");
      if (known) {
        kept.add(known.id);
        await tx.execute(
          sql`update delivery_option set name = ${one.name.trim().slice(0, 120)}, description = ${description}, fee = ${one.fee},
              free_above = ${one.freeAbove ?? null}, areas = ${sql`array[${sql.join(areas.map((area) => sql`${area}`), sql`, `)}]::text[]`},
              active = ${one.active}, sort = ${sort}, updated_by = ${me.id}, updated_at = now()
            where id = ${known.id}`,
        );
      } else
        await tx.execute(
          sql`insert into delivery_option (code, name, description, fee, free_above, areas, active, sort, updated_by)
            values (${codeOf(one.name.trim(), taken)}, ${one.name.trim().slice(0, 120)}, ${description}, ${one.fee},
              ${one.freeAbove ?? null}, ${sql`array[${sql.join(areas.map((area) => sql`${area}`), sql`, `)}]::text[]`},
              ${one.active}, ${sort}, ${me.id})`,
        );
    }
    // Left out of the list: switched off, kept for the orders placed with it.
    for (const row of before)
      if (!kept.has(row.id) && row.active)
        await tx.execute(
          sql`update delivery_option set active = false, sort = ${input.length + row.sort}, updated_by = ${me.id}, updated_at = now() where id = ${row.id}`,
        );
  });
  await pushDeliveryOptions(db);
  return deliveryOptions(db);
}

/** The website's delivery address, beside its catalogue address (2MG: /api/crm/catalog →
 *  /api/crm/delivery); none without a stock link. */
export function deliveryUrlOf(catalogUrl: string | null | undefined): string | null {
  const url = allowedUrl(catalogUrl);
  if (!url) return null;
  const at = new URL(url);
  at.pathname = at.pathname.replace(/\/catalog\/?$/, "/delivery");
  if (!at.pathname.endsWith("/delivery")) at.pathname = "/api/crm/delivery";
  at.search = "";
  return at.toString();
}

/** The list as the website reads it (its lib/crm-delivery.ts): pesos, every option. */
export function deliveryBody(options: DeliveryOption[]) {
  return options.map((one) => ({
    code: one.code,
    name: one.name,
    description: one.description,
    fee: one.fee / 100,
    freeAbove: one.freeAbove == null ? null : one.freeAbove / 100,
    areas: one.areas,
    active: one.active,
    sort: one.sort,
  }));
}

/** Sends every website with a stock link the list, when it changed since the website took it
 *  (and tries again on the next pass when it was refused). Nothing while no option is on. */
export async function pushDeliveryOptions(db: Database): Promise<number> {
  const options = await deliveryOptions(db);
  if (!options.some((one) => one.active)) return 0;
  const list = deliveryBody(options);
  const hash = createHash("sha256").update(JSON.stringify(list)).digest("hex");
  const sites = await rows<{ id: number; name: string; secret: string; url: string | null; hash: string | null; error: string | null }>(
    db,
    sql`select id::int as id, name, secret, config->>'catalogUrl' as url, config->>'deliveryHash' as hash,
        config->>'deliveryError' as error
      from channel_account where kind = 'website' and active`,
  );
  let sent = 0;
  for (const site of sites) {
    const url = deliveryUrlOf(site.url);
    if (!url || (site.hash === hash && !site.error)) continue;
    const body = JSON.stringify({ event: "delivery.options", sentAt: new Date().toISOString(), options: list });
    const answer = await postToWebsite(url, body, unseal(site.secret), "delivery.options");
    const ok = answer.status >= 200 && answer.status < 300;
    const said = typeof answer.json?.error === "string" ? answer.json.error.slice(0, 300) : null;
    await db.execute(
      sql`update channel_account set config = config || ${JSON.stringify(
        ok
          ? { deliveryHash: hash, deliverySentAt: new Date().toISOString(), deliveryError: null }
          : { deliveryError: said ?? (answer.status ? `${site.name} answered ${answer.status}.` : `${site.name} didn't answer.`) },
      )}::jsonb where id = ${site.id}`,
    );
    if (ok) sent += 1;
  }
  return sent;
}

/** The option a website order was placed with, as the website sent it; null when it sent none. */
export function deliveryOfOrder(raw: unknown): { option: string | null; name: string | null; area: DeliveryArea | null } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const said = raw as Record<string, unknown>;
  const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
  const area = DELIVERY_AREAS.includes(said.area as DeliveryArea) ? (said.area as DeliveryArea) : null;
  const found = { option: text(said.option, 80), name: text(said.optionName, 120), area };
  return found.option || found.name || found.area ? found : null;
}
