// Sample CRM and Sales Hub work for the practice copy (14 Dec, the developer: "fill in sample data for
// the CRM and Sales Hub so I can check"). For each sample seller (sample.*) and the customers they
// added (scripts/sample-customers.ts): past orders with gaps (so some stopped ordering, Today's "Win
// them back"), follow-ups due, a call promised back, a quotation sent with no answer, deals at each
// stage (one won, one lost), a target for the month, a customer that looks like another (Clean-up),
// and a few new orders placed through the running app (Sales Hub). Runs again without doubling:
// every sample row carries a "sample-crm" mark and is skipped when there.
//
// Practice only: DATABASE_URL must be a database on this computer.
// Run: pnpm --filter @2mg/api exec tsx --env-file=.env scripts/sample-crm.ts

import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { openCompanies, postgresPlaces, type Running } from "../src/companies/registry";
import { rows } from "../src/db/index";
import { migrate } from "../src/db/migrate";

const url = process.env.DATABASE_URL;
if (!url || !/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(url))
  throw new Error("Practice only: DATABASE_URL must be a database on this computer.");
process.env.COMPANIES = "on";
process.env.CHANNEL_JOBS = "off";
const BASE = process.env.BASE_URL ?? "http://localhost:5280";
const env = readFileSync(new URL("../.env", import.meta.url), "utf8");
const password = (env.match(/^SEED_PASSWORD=(.*)$/m)?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
const MARK = "sample-crm";

const places = postgresPlaces(url);
const list = await openCompanies({
  control: await places.control(),
  places,
  home: {
    name: process.env.HOME_COMPANY_NAME ?? "2MG Inc.",
    code: process.env.HOME_COMPANY_CODE ?? "2MG",
    loginDomain: process.env.LOGIN_DOMAIN ?? "2mginc.com",
    loginId: process.env.HOME_COMPANY_LOGIN || undefined,
  },
  ready: async (db) => {
    await migrate(db);
    return { fetch: () => new Response("sample-crm", { status: 503 }) };
  },
});
const companies = list.all().filter((one) => ["2MG", "GPI"].includes(one.ref.code));

const daysAgo = (n: number) => {
  const day = new Date(Date.now() + 8 * 3600_000 - n * 86_400_000);
  return day.toISOString().slice(0, 10);
};

async function signIn(email: string): Promise<string | null> {
  if (!password) return null;
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) return null;
  // Every cookie it sets (each company keeps its own sign-in), name=value only.
  const all = res.headers.getSetCookie().map((one) => one.split(";")[0]).filter(Boolean);
  return all.length ? all.join("; ") : null;
}

const PRICE_KIND: Record<string, string> = {
  patient: "patient",
  doctor: "doctor",
  hospital: "hospital",
  drugstore: "drugstore",
  distributor: "distributor",
};

async function fill(one: Running) {
  const db = one.db;
  console.log(`\n${one.ref.name} (${one.ref.code})`);
  const [admin] = await rows<{ id: number }>(db, sql`select id::int as id from person where role = 'admin' and active order by id limit 1`);
  const sellers = await rows<{ id: number; email: string; name: string }>(
    db,
    sql`select p.id::int as id, p.email, p.name from person p
      where p.active and p.email like 'sample.%' and p.role in ('medrep', 'team_lead', 'manager', 'online')
        and exists (select 1 from customer c where c.added_by = p.id and c.active)
      order by p.email`,
  );
  const stages = await rows<{ id: number }>(db, sql`select id::int as id from deal_stage where active order by position, id`);

  for (const seller of sellers) {
    const customers = await rows<{ id: number; name: string; kind: string; city: string | null; phone: string | null; areaId: number | null }>(
      db,
      sql`select id::int as id, name, kind, city, phone, area_id::int as "areaId" from customer
        where added_by = ${seller.id} and active and merged_into is null and coalesce(note, '') not like '%(look-alike)%' and coalesce(note, '') not like '%(win-back sample)%' order by id`,
    );
    if (customers.length === 0) continue;
    const done: string[] = [];

    // 1. Past orders with gaps: the first stopped (due), the second late, the third lost; the rest fine.
    const [had] = await rows<{ n: number }>(db, sql`select count(*)::int as n from past_order where zoho_id like ${`${MARK}-${seller.id}-%`}`);
    if (!had?.n) {
      const patterns: { last: number; gap: number; n: number }[] = [
        { last: 40, gap: 28, n: 5 },
        { last: 80, gap: 30, n: 4 },
        { last: 210, gap: 30, n: 3 },
        { last: 8, gap: 30, n: 4 },
      ];
      let made = 0;
      for (const [index, customer] of customers.entries()) {
        const p = patterns[Math.min(index, patterns.length - 1)] as { last: number; gap: number; n: number };
        for (let k = 0; k < p.n; k++) {
          const total = 250_000 + ((index * 7 + k * 13) % 9) * 85_000;
          const [order] = await rows<{ id: number }>(
            db,
            sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source)
              values (${`${MARK}-${seller.id}-${customer.id}-${k}`}, ${`SO-S${seller.id}${customer.id}${k}`}, ${customer.id},
                ${daysAgo(p.last + k * p.gap)}::date, 'closed', ${total}, ${seller.name}, 'Sample history')
              on conflict (zoho_id) do nothing returning id::int as id`,
          );
          if (order)
            await db.execute(
              sql`insert into past_order_item (past_order_id, name, qty, unit_price) values (${order.id}, 'Sample medicine', 10, ${Math.round(total / 10)})`,
            );
          made++;
        }
      }
      done.push(`${made} past orders`);
    }

    // 2. Follow-ups: one late, one today, one next week.
    const [hasFollow] = await rows<{ n: number }>(db, sql`select count(*)::int as n from field_follow_up where person_id = ${seller.id} and what like ${`%[${MARK}]%`}`);
    if (!hasFollow?.n) {
      const c0 = customers[0] as (typeof customers)[number];
      const c1 = customers[1] ?? c0;
      await db.execute(
        sql`insert into field_follow_up (person_id, customer_id, due_on, kind, what) values
          (${seller.id}, ${c0.id}, ${daysAgo(2)}::date, 'order', ${`Ask for their next order [${MARK}]`}),
          (${seller.id}, ${c1.id}, ${daysAgo(0)}::date, 'payment', ${`Remind about the open invoice [${MARK}]`}),
          (${seller.id}, ${c0.id}, ${daysAgo(-7)}::date, 'visit', ${`Visit with the new price list [${MARK}]`})`,
      );
      done.push("3 follow-ups");
    }

    // 3. Calls: one reached last week, one promised back yesterday (no call since).
    const [hasCall] = await rows<{ n: number }>(db, sql`select count(*)::int as n from account_call where by_person = ${seller.id} and note like ${`%[${MARK}]%`}`);
    if (!hasCall?.n) {
      const c1 = customers[1] ?? (customers[0] as (typeof customers)[number]);
      const c0 = customers[0] as (typeof customers)[number];
      await db.execute(
        sql`insert into account_call (customer_id, by_person, at, outcome, note, next_on) values
          (${c0.id}, ${seller.id}, now() - interval '6 days', 'reached', ${`Talked about stock for next month [${MARK}]`}, null),
          (${c1.id}, ${seller.id}, now() - interval '3 days', 'call_back', ${`Busy in a meeting, call back [${MARK}]`}, ${daysAgo(1)}::date)`,
      );
      done.push("2 calls");
    }

    // 4. A quotation sent five days ago, no answer yet.
    const [hasQuote] = await rows<{ n: number }>(db, sql`select count(*)::int as n from quotation where seller_id = ${seller.id} and asked like ${`%[${MARK}]%`}`);
    const priceKind = PRICE_KIND[(customers[0] as (typeof customers)[number]).kind] ?? "patient";
    const [medicine] = await rows<{ id: number; name: string; amount: number }>(
      db,
      sql`select m.id::int as id, m.name, p.amount from medicine m join medicine_price p on p.medicine_id = m.id and p.buyer_type = ${priceKind}
        where m.active and p.amount > 0 and exists (select 1 from batch b join stock s on s.batch_id = b.id where b.medicine_id = m.id and s.qty > 20)
        order by m.id limit 1`,
    );
    if (!hasQuote?.n && medicine && admin) {
      const quoted = customers.find((one) => one.kind !== "patient") ?? (customers[0] as (typeof customers)[number]);
      const [q] = await rows<{ id: number }>(
        db,
        sql`insert into quotation (code, customer_id, seller_id, raised_by, status, asked, created_at, updated_at)
          values (${`QT-S${seller.id}`}, ${quoted.id}, ${seller.id}, ${seller.id}, 'sent', ${`Price for 50 boxes [${MARK}]`},
            now() - interval '6 days', now() - interval '5 days')
          on conflict (code) do nothing returning id::int as id`,
      );
      if (q) {
        const lines = [{ medicineId: medicine.id, name: medicine.name, qty: 50, priceKind, listPrice: medicine.amount, unitPrice: medicine.amount, reason: null, free: false, vat: "exempt" }];
        await db.execute(
          sql`insert into quotation_version (quotation_id, n, lines, total, valid_until, made_by)
            values (${q.id}, 1, ${JSON.stringify(lines)}::jsonb, ${medicine.amount * 50}, ${daysAgo(-25)}::date, ${seller.id})`,
        );
        done.push("1 quotation");
      }
    }

    // 5. Deals: one at each stage, one won this month, one lost; and a target for the month.
    const [hasDeal] = await rows<{ n: number }>(db, sql`select count(*)::int as n from deal where owner_id = ${seller.id} and note like ${`%[${MARK}]%`}`);
    if (!hasDeal?.n && stages.length) {
      const titles = ["First stock order", "Formulary listing", "Quarterly supply", "Price agreement for next year", "Hospital-wide switch", "New branch opening"];
      for (const [index, stage] of stages.entries()) {
        const customer = customers[index % customers.length] as (typeof customers)[number];
        await db.execute(
          sql`insert into deal (customer_id, owner_id, title, amount, expected_on, stage_id, note, created_by)
            values (${customer.id}, ${seller.id}, ${titles[index] ?? "Deal"}, ${(index + 2) * 4_500_000}, ${daysAgo(index === 0 ? 5 : -(index * 12))}::date,
              ${stage.id}, ${`Sample deal [${MARK}]`}, ${seller.id})`,
        );
      }
      const c0 = customers[0] as (typeof customers)[number];
      await db.execute(
        sql`insert into deal (customer_id, owner_id, title, amount, expected_on, stage_id, status, closed_at, note, created_by) values
          (${c0.id}, ${seller.id}, ${titles[4]}, 12000000, ${daysAgo(3)}::date, ${(stages.at(-1) as { id: number }).id}, 'won', now() - interval '2 days', ${`Sample deal [${MARK}]`}, ${seller.id})`,
      );
      await db.execute(
        sql`insert into deal (customer_id, owner_id, title, amount, expected_on, stage_id, status, lost_reason, closed_at, note, created_by) values
          (${(customers[1] ?? c0).id}, ${seller.id}, ${titles[5]}, 6500000, ${daysAgo(4)}::date, ${(stages[1] ?? stages[0] as { id: number }).id}, 'lost', 'Went with a cheaper brand', now() - interval '1 day', ${`Sample deal [${MARK}]`}, ${seller.id})`,
      );
      if (admin)
        await db.execute(
          sql`insert into deal_target (person_id, month, amount, set_by) values (${seller.id}, date_trunc('month', now() at time zone 'Asia/Manila')::date, 30000000, ${admin.id})
            on conflict (person_id, month) do nothing`,
        );
      done.push(`${stages.length + 2} deals and a target`);
    }

    // 6. A customer that looks like their first one (Clean-up's "Look like one").
    const first = customers[0] as (typeof customers)[number];
    const [hasTwin] = await rows<{ n: number }>(db, sql`select count(*)::int as n from customer where added_by = ${seller.id} and coalesce(note, '') like '%(look-alike)%'`);
    if (!hasTwin?.n) {
      // The same letters, written another way, kept apart by its mark only in this script's check.
      await db.execute(
        sql`insert into customer (name, kind, city, added_by, area_id, note)
          values (${`${first.name.toUpperCase()}.`}, ${first.kind}, ${first.city}, ${seller.id}, ${first.areaId}, ${"Added twice by mistake (look-alike)"})`,
      );
      done.push("1 look-alike customer");
    }

    // 8. Three customers who stopped ordering (Today's "Win them back"): due, late and lost, each
    // with a few months of orders before, of the kind the seller looks after (not a patient: a
    // patient counts on the list of whoever sold their last order here).
    const [hasQuiet] = await rows<{ n: number }>(db, sql`select count(*)::int as n from customer where added_by = ${seller.id} and coalesce(note, '') like '%(win-back sample)%'`);
    if (!hasQuiet?.n) {
      const kind = customers.find((one) => one.kind !== "patient")?.kind ?? first.kind;
      const NAMES: Record<string, string[]> = {
        doctor: ["Dr. Ramon Villareal", "Dra. Teresita Gomez", "Dr. Alfredo Pascual"],
        hospital: ["Sample St. Jude Hospital", "Sample Riverside Medical Center", "Sample Good Shepherd Hospital"],
        drugstore: ["Sample Botica San Isidro", "Sample Mercury Corner Drugs", "Sample Botika ni Aling Nena"],
        distributor: ["Sample Northstar Pharma Supply", "Sample Cordillera Med Distributors", "Sample Bicol Drug Wholesale"],
        government: ["Sample Rural Health Unit of Tanay", "Sample City Health Office of Lipa", "Sample Provincial Hospital of Bulacan"],
        patient: ["Rogelio Manalo", "Felicidad Ocampo", "Danilo Esguerra"],
      };
      const plans = [
        { last: 35, gap: 28, n: 5 },
        { last: 70, gap: 30, n: 4 },
        { last: 200, gap: 30, n: 4 },
      ];
      for (const [index, plan] of plans.entries()) {
        const name = (NAMES[kind] ?? NAMES.patient)?.[index] ?? `Sample customer ${index + 1}`;
        const [made] = await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, added_by, area_id, note)
            values (${name}, ${kind}, ${first.city ?? "Quezon City"}, ${seller.id}, ${first.areaId}, ${"Sample customer who stopped ordering (win-back sample)"})
            returning id::int as id`,
        );
        for (let k = 0; k < plan.n; k++) {
          const total = 380_000 + k * 45_000;
          const [order] = await rows<{ id: number }>(
            db,
            sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source)
              values (${`${MARK}-${seller.id}-${made?.id}-${k}`}, ${`SO-W${made?.id}${k}`}, ${made?.id}, ${daysAgo(plan.last + k * plan.gap)}::date,
                'closed', ${total}, ${seller.name}, 'Sample history')
              on conflict (zoho_id) do nothing returning id::int as id`,
          );
          if (order)
            await db.execute(sql`insert into past_order_item (past_order_id, name, qty, unit_price) values (${order.id}, 'Sample medicine', 10, ${Math.round(total / 10)})`);
        }
      }
      done.push("3 customers who stopped ordering");
    }

    // 7. Sales Hub: two orders placed through the running app, as the seller would.
    const cookie = await signIn(seller.email);
    if (cookie) {
      const [placed] = await rows<{ n: number }>(
        db,
        sql`select count(*)::int as n from sales_order where medrep_id = ${seller.id} and coalesce(note, '') like ${`%[${MARK}]%`}`,
      );
      let ok = 0;
      const tried: string[] = [];
      if (!placed?.n) {
        for (const customer of customers.slice(0, 2)) {
          const kind = PRICE_KIND[customer.kind] ?? "patient";
          const meds = await rows<{ id: number }>(
            db,
            sql`select m.id::int as id from medicine m join medicine_price p on p.medicine_id = m.id and p.buyer_type = ${kind}
              where m.active and p.amount > 0 and exists (select 1 from batch b join stock s on s.batch_id = b.id where b.medicine_id = m.id and s.qty > 20)
              order by m.id limit 2`,
          );
          if (!meds.length) continue;
          const res = await fetch(`${BASE}/api/orders`, {
            method: "POST",
            headers: { "content-type": "application/json", cookie },
            body: JSON.stringify({
              customerId: customer.id,
              items: meds.map((one, at) => ({ medicineId: one.id, qty: 2 + at, priceKind: kind })),
              note: `Sample order [${MARK}]`,
              paymentTerm: "COD",
            }),
          });
          if (res.ok) ok++;
          else tried.push(`${customer.name}: ${((await res.json().catch(() => ({}))) as { message?: string }).message ?? res.status}`);
        }
        done.push(`${ok} orders placed`);
        if (tried.length) done.push(`not placed: ${tried.join("; ")}`);
      }
    } else done.push("couldn't sign in to place orders");

    console.log(`  ${seller.email}: ${done.length ? done.join(", ") : "already filled"}`);
  }

  // 7. Field work (PLAN 50) for each field seller: this month's field days with their visits and
  //    day reports, today's route, visit classes on their customers, a sales target and samples in
  //    hand, so Field's Dashboard has something to show. Once per seller and month.
  const fieldSellers = await rows<{ id: number; email: string }>(
    db,
    sql`select p.id::int as id, p.email from person p where p.active and p.email like 'sample.%' and p.role = 'medrep'
      and person_works(p.id) = 'field' and exists (select 1 from customer c where c.added_by = p.id and c.active and c.kind <> 'patient')
      order by p.email`,
  );
  for (const seller of fieldSellers) {
    const [had] = await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from visit where person_id = ${seller.id} and day >= date_trunc('month', (now() at time zone 'Asia/Manila'))::date`,
    );
    // Pins and the next days' places to visit (14 Dec): added once, even where the month was filled.
    const pinless = await rows<{ id: number }>(
      db,
      sql`select id::int as id from customer where added_by = ${seller.id} and active and merged_into is null and kind <> 'patient' order by id limit 8`,
    );
    const SPOTS = ["14.5547,121.0244", "14.5869,121.0614", "14.6091,121.0223", "14.5352,121.0002", "14.6507,121.0494", "14.5764,121.0851", "14.5995,120.9842", "14.5176,121.0509"];
    for (const [at, one] of pinless.entries())
      await db.execute(sql`update customer set pin = ${SPOTS[at % SPOTS.length]} where id = ${one.id} and pin is null`);
    const [ahead] = await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from visit where person_id = ${seller.id} and status = 'planned' and day > (now() at time zone 'Asia/Manila')::date`,
    );
    if (!ahead?.n)
      for (const [at, one] of pinless.slice(0, 5).entries())
        await db.execute(
          sql`insert into visit (person_id, customer_id, day, status, made_by)
            values (${seller.id}, ${one.id}, (now() at time zone 'Asia/Manila')::date + ${1 + Math.floor(at / 2)}::int, 'planned', ${seller.id})
            on conflict do nothing`,
        );
    if (had?.n) {
      console.log(`  ${seller.email}: field work already filled`);
      continue;
    }
    const customers = await rows<{ id: number }>(
      db,
      sql`select id::int as id from customer where added_by = ${seller.id} and active and merged_into is null and kind <> 'patient' order by id limit 8`,
    );
    const classes = ["A", "B", "C", "B", "A", "C", "D", "B"];
    for (const [at, one] of customers.entries())
      await db.execute(sql`update customer set visit_class = ${classes[at] ?? "C"} where id = ${one.id} and visit_class is null`);
    const days = await rows<{ day: string }>(
      db,
      sql`select d::date::text as day from generate_series(date_trunc('month', (now() at time zone 'Asia/Manila'))::date,
          (now() at time zone 'Asia/Manila')::date - 1, interval '1 day') d
        where extract(isodow from d) < 6 order by d desc limit 6`,
    );
    let visits = 0;
    for (const [at, { day }] of days.entries()) {
      await db.execute(
        sql`insert into field_day (person_id, day, work_type, started_at, ended_at, report_status, sent_at)
          values (${seller.id}, ${day}::date, 'hq', ${day}::date + time '08:30' at time zone 'Asia/Manila',
            ${day}::date + time '17:00' at time zone 'Asia/Manila', ${at % 3 === 2 ? "open" : "sent"},
            ${at % 3 === 2 ? null : sql`${day}::date + time '17:30' at time zone 'Asia/Manila'`})
          on conflict (person_id, day) do nothing`,
      );
      const seen = customers.slice(at % 3, (at % 3) + 3);
      for (const one of seen) {
        await db.execute(
          sql`insert into visit (person_id, customer_id, day, status, checked_in_at, done_at, made_by)
            values (${seller.id}, ${one.id}, ${day}::date, 'done', ${day}::date + time '10:00' at time zone 'Asia/Manila',
              ${day}::date + time '10:30' at time zone 'Asia/Manila', ${seller.id})
            on conflict do nothing`,
        );
        visits++;
      }
    }
    // Today's route: three planned, the first done.
    for (const [at, one] of customers.slice(3, 6).entries())
      await db.execute(
        sql`insert into visit (person_id, customer_id, day, status, checked_in_at, done_at, made_by)
          values (${seller.id}, ${one.id}, (now() at time zone 'Asia/Manila')::date, ${at === 0 ? "done" : "planned"},
            ${at === 0 ? sql`now()` : null}, ${at === 0 ? sql`now()` : null}, ${seller.id})
          on conflict do nothing`,
      );
    await db.execute(
      sql`insert into sales_target (person_id, month, amount, set_by)
        values (${seller.id}, date_trunc('month', (now() at time zone 'Asia/Manila'))::date, 30000000, ${admin?.id ?? seller.id})
        on conflict (person_id, month) do nothing`,
    );
    const batches = await rows<{ id: number }>(db, sql`select id::int as id from batch order by id limit 2`);
    for (const [at, batch] of batches.entries())
      await db.execute(
        sql`insert into sample_stock (person_id, kind, batch_id, qty) values (${seller.id}, 'samples', ${batch.id}, ${12 + at * 6})
          on conflict (person_id, kind, batch_id) do nothing`,
      );
    console.log(`  ${seller.email}: ${days.length} field days, ${visits} visits, today's route, a target, samples`);
  }
}

for (const one of companies) await fill(one);
process.exit(0);
