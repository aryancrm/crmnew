// What is the Online desk's, in SQL, one rule for every page that counts it (Aryan's answers, 29 Nov).
// - Its enquiries: its own cases, and the ones it handed to PAP for a guarantee letter ("PAP is only
//   a way orders come: those enquiries and orders count"). PAP's referral cases from the MedReps and
//   the cases PAP opened itself stay PAP's.
// - Whose enquiry it is: the agent working it; one handed to PAP, the agent it came from (the sale
//   stays theirs, 22 Nov).
// - Waiting for the desk's answer: a chat whose last message is the customer's, or a case typed by
//   hand (a call, a walk-in) that nobody has started: no quotation, no prescription, no order yet.

import { type SQL, sql } from "drizzle-orm";

/** One of the Online desk's people (its agents, the Online channel's MedReps, and the Admin, who
 *  types enquiries too), by a person id column: the same people a case goes back to when its
 *  patient won't use a guarantee letter after all (service.ts saveLead). */
export const deskPersonSql = (column: SQL): SQL =>
  sql`exists (select 1 from person dp where dp.id = ${column}
    and (dp.role in ('online', 'admin') or (dp.role = 'medrep' and dp.channel_id = (select id from channel where code = 'ONLINE'))))`;

/** The Online desk's enquiries: its own, and those it handed to PAP. */
export const deskEnquirySql = (alias = "l"): SQL => {
  const l = sql.raw(alias);
  // from_desk: handed over from the desk, whoever owned it or nobody (6 Dec, migration 0194).
  return sql`(${l}.desk = 'online' or (${l}.desk = 'pap' and (${l}.from_desk or ${deskPersonSql(sql`${l}.origin_person_id`)})))`;
};

/** Who a desk enquiry counts for: its agent, or (handed to PAP) the agent it came from. */
export const deskAgentSql = (alias = "l"): SQL => {
  const l = sql.raw(alias);
  return sql`(case when ${l}.desk = 'pap' then ${l}.origin_person_id else ${l}.assigned_to end)`;
};

/** A case waiting for the desk's answer: open, and either a chat waiting for our reply, or typed by
 *  hand and left at New (not started: no quotation, no prescription on file, no order). Typed by
 *  hand: made by a person on the desk's New enquiry (service.ts addLead, which marks it opened as
 *  it is made), not a chat; a website's case and one brought over from the old CRM are not. */
export const waitsForAnswerSql = (alias = "l"): SQL => {
  const l = sql.raw(alias);
  return sql`(${l}.state = 'open' and (${l}.awaiting_reply or (${l}.created_by is not null and ${l}.opened_at is not null and ${l}.legacy_id is null
    and ${l}.chat_key is null and ${l}.chat_channel is null and ${l}.case_type = 'enquiry' and ${l}.order_id is null
    and ${l}.quote_lines = '[]'::jsonb
    and not exists (select 1 from lead_file wf where wf.lead_id = ${l}.id and wf.active and wf.kind = 'rx'))))`;
};

/** Since when a waiting case has waited: a chat since the customer's last message, a case typed by
 *  hand since it came in. */
export const waitingSinceSql = (alias = "l"): SQL => {
  const l = sql.raw(alias);
  return sql`(case when ${l}.awaiting_reply then coalesce(${l}.last_inbound_at, ${l}.last_activity_at) else ${l}.first_contact_at end)`;
};
