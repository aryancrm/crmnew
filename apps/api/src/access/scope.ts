// Data scopes as SQL (5 Dec 2026, phase C): the part of the company a scoped role covers, turned into
// a condition on a query's own columns. A list that opts in (allow(…, { scoped: true })) adds
// `inScope(limit, columns)`; a limit of null means everything, an empty one nothing.

import { type SQL, sql } from "drizzle-orm";
import type { Limit } from "./rules";

const list = (ids: number[]) => sql.join(ids.map((id) => sql`${id}`), sql`, `);

/** The condition: the record's channel, area or org unit is one the limit covers. */
export function inScope(limit: Limit | null, columns: { channel?: SQL; area?: SQL; unit?: SQL }): SQL {
  if (!limit) return sql`true`;
  const parts: SQL[] = [];
  if (columns.channel && limit.channels.length) parts.push(sql`${columns.channel} in (${list(limit.channels)})`);
  if (columns.area && limit.areas.length) parts.push(sql`${columns.area} in (${list(limit.areas)})`);
  if (columns.unit && limit.units.length) parts.push(sql`${columns.unit} in (${list(limit.units)})`);
  return parts.length ? sql`(${sql.join(parts, sql` or `)})` : sql`false`;
}

export const coversNothing = (limit: Limit | null) => Boolean(limit && !limit.channels.length && !limit.areas.length && !limit.units.length);
