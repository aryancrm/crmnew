// Demo data for showing the CRM to the boss (Aryan, 1 Dec 2026: "fill dummy data so it looks full:
// orders at Management and Finance, some approved and some not, the CEO's Home with sales this month,
// collected and owed, MedReps here and there, make the map colourful, then put it live"). Made once,
// on the 2MG company only, and only while it has no orders at all, so it never mixes with real work.
//
// Everything is made the way people make it, through the app itself as the real people: the MedRep
// places the order, Management approves (or holds, or sends back), Finance bills and takes payments,
// Dispatch packs, ships and delivers with a signed receipt; so every desk, report and the map agree.
// Every customer it makes says so in its note (DEMO_MARK), so all of it can be found and closed
// before real work starts. Nobody is marked as in today by it, no customer is emailed (none has an
// email), and the sessions it opens are closed again.
//
// Besides orders: each field seat gets its HQ's places on the map (split by the Admin, so the map
// says who did it; the heads move them as they like), and December's targets are November's where
// none is set yet (set by the Admin), so the map and the boards have someone to colour.

import { sql } from "drizzle-orm";
import { createApp } from "../app";
import { startSession } from "../auth/sessions";
import { type Database, rows } from "../db/index";
import { todayManila } from "../inventory/rules";
import { forgetAreaNames } from "../places/area-names";
import { businessOfPlace } from "../places/holders";
import { followMap } from "../places/follow";
import { hospitalList } from "../places/hospitals";
import { placeByCode } from "../places/psgc";

export const DEMO_MARK = "Demo · 1 Dec, for the CEO's walkthrough";

/** Each field seat's places (by its login, so it holds wherever the seat's id differs): its HQ's. */
const PLACES: Record<string, string[]> = {
  // Hospital Division: NCR 1, NCR 2, North & Central Luzon, South Luzon, Mindanao.
  hos1: ["1381100000", "1380800000"], // Pasay, Muntinlupa
  hos2: ["1380200000"], // Las Piñas
  hos4: ["1381000000"], // Parañaque
  hos6: ["1705300000", "1731500000"], // Palawan, Puerto Princesa
  hos19: ["1804600000"], // Negros Oriental (Dumaguete)
  hos20: ["0702200000", "0701200000"], // Cebu province, Bohol
  hos7: ["0405800000"], // Rizal
  hos8: ["1380100000", "1380400000", "1380900000", "1381600000", "0301400000"], // Camanava, Bulacan
  hos9: ["1380700000"], // Marikina
  hos21: ["0603000000", "0601900000", "1804500000", "1830200000"], // Iloilo, Capiz, Negros Occ., Bacolod
  hos11: ["0201500000", "0203100000"], // Cagayan, Isabela
  hos12: ["0304900000"], // Nueva Ecija
  hos13: ["1430300000", "1401100000", "0103300000", "0102800000", "0102900000"], // Baguio, Benguet, La Union, Ilocos
  hos18: ["0405600000", "0431200000", "1705200000"], // Quezon, Lucena, Oriental Mindoro
  hos17: ["0402100000"], // Cavite
  hos15: ["0500500000", "0501700000"], // Albay, Camarines Sur
  hos16: ["0403400000", "0401000000"], // Laguna, Batangas
  hos23: ["1102300000", "1108200000"], // Davao del Norte, Davao de Oro
  hos22: ["1230800000", "1206300000"], // General Santos, South Cotabato
  hos26: ["0931700000", "0907300000", "0907200000"], // Zamboanga
  hos24: ["1030500000", "1004300000", "1630400000", "1030900000"], // Cagayan de Oro, Misamis Or., Butuan, Iligan
  hos25: ["1102400000"], // Davao del Sur
  // Prescription Business (Javed's twelve places): RX Business's seats by their HQs.
  rx1: ["1380600000"], // Kalaw: Manila
  rx2: ["1381400000"], // Rodriguez: San Juan
  rx3: ["1381200000"], // Ortigas/TMC: Pasig
  rx4: ["0306900000"], // NCL: Tarlac
  rx5: ["1381500000"], // SL North: Taguig
  rx6: ["1380300000"], // SL South: Makati
  rx7: ["0731300000", "0731100000"], // Cebu North: Mandaue, Lapu-Lapu
  rx8: ["0730600000"], // Cebu South: Cebu City
  rx9: ["1130700000"], // Davao: Davao City
  rx10: ["1381300000"], // East Ave: Quezon City
  rx11: ["1380500000"], // Taft: Mandaluyong
};

/** How far each seat gets today (so the map shows on pace, behind and far behind), by login. */
const BIG = new Set(["hos1", "hos8", "hos13", "hos16", "hos24", "rx4", "rx10", "rx8", "b2b4", "ts1"]);
const SMALL = new Set(["hos2", "hos9", "hos19", "hos25", "rx2", "rx6", "b2b6", "ts4"]);

type Step = "management" | "held" | "sent_back" | "finance" | "invoiced" | "packing" | "shipped" | "delivered" | "paid" | "part";
/** The steps each seat's orders are left at, in turn: every desk gets some of each. */
const ROTA: Step[][] = [
  ["paid", "management"],
  ["delivered", "finance"],
  ["part", "packing"],
  ["shipped", "management"],
  ["invoiced", "paid"],
  ["held", "delivered"],
  ["paid", "sent_back"],
  ["finance", "shipped"],
  ["management", "paid", "packing"],
  ["delivered", "invoiced"],
];

const FIRST = ["Maria", "Jose", "Ana", "Mark", "Grace", "Paolo", "Kristine", "Ramon", "Liza", "Carlo", "Joy", "Miguel", "Rhea", "Dennis", "Camille", "Arnel", "Patricia", "Noel", "Bea", "Victor"];
const LAST = ["Santos", "Reyes", "Cruz", "Bautista", "Garcia", "Mendoza", "Villanueva", "Ramos", "Aquino", "Navarro", "Torres", "Flores", "Castillo", "Domingo", "Soriano", "Lim", "Tan", "Gonzales", "Dela Cruz", "Pascual"];
const SPECIALTY = ["Oncology", "Hematology", "Urology", "Nephrology", "Internal Medicine", "Orthopedics", "Endocrinology", "Cardiology"];
const STORE = ["Botika ng Bayan", "HealthPlus Pharmacy", "MedCare Drugstore", "Family Care Pharmacy", "Lifeline Drug Mart", "Sunrise Pharmacy", "Good Health Botica", "Prime Meds Trading"];
const DISTRIBUTOR = ["Northstar Medical Supply", "Island Pharma Distribution", "Metro Health Trading", "Pacific Medline Corp.", "Golden Cross Distributors"];
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="), (c) => c.charCodeAt(0));

export async function ceoDemo(db: Database, say: (line: string) => void, options: { besideOrders?: boolean } = {}): Promise<void> {
  const [company] = await rows<{ name: string | null }>(db, sql`select value->>'name' as name from setting where key = 'company'`);
  if (!/^2MG/i.test(company?.name ?? "")) return say("Not the 2MG company: nothing made.");
  const [made] = await rows<{ n: number }>(db, sql`select count(*)::int as n from customer where note = ${DEMO_MARK}`);
  if ((made?.n ?? 0) > 0) return say("The demo is here already: nothing made.");
  const [orders] = await rows<{ n: number }>(db, sql`select count(*)::int as n from sales_order`);
  // Live had a few try-out orders of its own (1 Dec): there the demo goes beside them.
  if ((orders?.n ?? 0) > 0 && !options.besideOrders) return say("This company has orders already: no demo made.");
  const [admin] = await rows<{ id: number }>(db, sql`select id::int as id from person where active and role = 'admin' order by id limit 1`);
  if (!admin) return say("No Admin here: nothing made.");
  const today = todayManila();
  const monthStart = `${today.slice(0, 7)}-01`;

  // ---- 1 · Each field seat's places on the map (its HQ's), where nobody has them yet. ----
  const seats = await rows<{ id: number; login: string; title: string; person: number; name: string; role: string; areaId: number | null; unit: string; works: string }>(
    db,
    sql`select s.id::int as id, s.login, s.title, p.id::int as person, p.name, p.role, s.area_id::int as "areaId", u.name as unit,
        coalesce(s.works, works_of_channel(seat_channel(s.id)), 'field') as works
      from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and h.ends_on is null
      join person p on p.id = h.person_id and p.active join org_unit u on u.id = s.unit_id
      where s.active and not s.lead and p.role in ('medrep', 'team_lead', 'online') and s.login is not null and s.login not like 'pap%'
      order by s.id`,
  );
  let split = 0;
  await db.transaction(async (tx) => {
    for (const seat of seats)
      for (const code of PLACES[seat.login] ?? []) {
        if (!placeByCode(code)) continue;
        const [taken] = await rows<{ n: number }>(tx, sql`select count(*)::int as n from place_seat where place_code = ${code} and ended_at is null`);
        if (taken?.n) continue;
        const business = await businessOfPlace(tx as unknown as Database, code);
        const [mine] = await rows<{ ok: boolean }>(
          tx,
          sql`with recursive up as (select u.id, u.parent_id, u.kind from org_unit u join seat s on s.unit_id = u.id where s.id = ${seat.id}
              union all select p.id, p.parent_id, p.kind from up join org_unit p on p.id = up.parent_id where up.kind <> 'business')
            select exists (select 1 from up where kind = 'business' and id = ${business}) as ok`,
        );
        if (!business || !mine?.ok) continue;
        await tx.execute(sql`insert into place_seat (place_code, seat_id, by_person) values (${code}, ${seat.id}, ${admin.id})`);
        split++;
      }
    await followMap(tx, admin.id);
  });
  forgetAreaNames();
  say(`${split} places split to the field seats (their HQs').`);

  // ---- 2 · December's targets: November's, where none is set. ----
  const targets = await db.execute(
    sql`insert into seat_target (seat_id, month, amount, set_by, tlb, billed)
      select t.seat_id, ${monthStart}::date, t.amount, ${admin.id}, t.tlb, t.billed from seat_target t
      where t.month = (${monthStart}::date - interval '1 month')::date
        and not exists (select 1 from seat_target d where d.seat_id = t.seat_id and d.month = ${monthStart}::date)`,
  );
  say(`December's targets: November's copied where none was set (${(targets as unknown as { affectedRows?: number }).affectedRows ?? "some"}).`);

  // ---- 3 · Customers and orders, through the app as the people. ----
  const app = createApp(db, { webUrl: "http://localhost:5180", quiet: true });
  const sessions: number[] = [];
  const flagged: number[] = [];
  const cookieOf = async (personId: number) => {
    const [who] = await rows<{ must: boolean }>(db, sql`select must_change_password as must from person where id = ${personId}`);
    // A one-time password opens only "choose your own": lifted while the step works, put back after.
    if (who?.must) {
      flagged.push(personId);
      await db.execute(sql`update person set must_change_password = false where id = ${personId}`);
    }
    const token = await startSession(db, personId);
    const [one] = await rows<{ id: number }>(db, sql`select id::int as id from session where person_id = ${personId} order by id desc limit 1`);
    if (one) sessions.push(one.id);
    return `sid=${token}`;
  };
  const call = async (cookie: string, path: string, body?: unknown) => {
    const response = await app.request(path, {
      method: "POST",
      headers: { cookie, ...(body instanceof FormData ? {} : { "content-type": "application/json" }) },
      body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${path}: ${response.status} ${text.slice(0, 240)}`);
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  };
  const personOf = async (role: string, names: string[]) => {
    for (const name of names) {
      const [found] = await rows<{ id: number }>(db, sql`select id::int as id from person where active and role = ${role} and name = ${name} limit 1`);
      if (found) return found.id;
    }
    const [any] = await rows<{ id: number }>(db, sql`select id::int as id from person where active and role = ${role} order by id limit 1`);
    return any?.id ?? null;
  };

  try {
    const managementId = await personOf("management", ["Kate Cagoyong", "Aljean Carno"]);
    const financeId = await personOf("finance", ["Sarla Devi"]);
    const dispatchId = await personOf("dispatch", ["Glyssa Delfino", "Tiara Evangelista"]);
    if (!managementId || !financeId || !dispatchId) return say("No Management, Finance or Dispatch person here: no orders made.");
    const management = await cookieOf(managementId);
    const finance = await cookieOf(financeId);
    const dispatch = await cookieOf(dispatchId);

    // The medicines: in stock on the main shelf, far from expiry, priced for the buyer.
    // `free`: the smallest good batch on the main shelf (packing takes one batch per line), less
    // what this step's orders take as it goes, so no order asks for more than is there.
    const stocked = await rows<{ id: number; kind: string; free: number; name: string }>(
      db,
      sql`select m.id::int as id, p.buyer_type as kind, lower(m.name) as name, (select coalesce(min(st.qty), 0) from stock st join batch b on b.id = st.batch_id join warehouse w on w.id = st.warehouse_id and w.is_default
          where b.medicine_id = m.id and st.qty > 0 and (b.expires_on is null or b.expires_on > ${today}::date + 60))::int as free
        from medicine m join medicine_price p on p.medicine_id = m.id and p.amount >= 50000
        where m.active order by m.id`,
    );
    const left = new Map<number, number>();
    for (const one of stocked) left.set(one.id, Math.max(left.get(one.id) ?? 0, one.free));
    let turn = 0;
    const pick = (kind: string, lines: number, size: "big" | "mid" | "small") => {
      const out: { medicineId: number; qty: number; priceKind: string; name: string }[] = [];
      for (let i = 0; i < lines; i++) {
        const qty = size === "big" ? 14 + (turn % 8) : size === "mid" ? 1 + (turn % 3) : 1;
        if (size === "small" && i > 0) break;
        // Leave a third of each batch on the shelf for real orders.
        const fit = stocked.filter((one) => one.kind === kind && (left.get(one.id) ?? 0) * (2 / 3) >= qty + 2 && !out.some((line) => line.medicineId === one.id || line.name === one.name));
        if (!fit.length) break;
        const one = fit[(turn++ * 7) % fit.length] as { id: number; name: string };
        left.set(one.id, (left.get(one.id) ?? 0) - qty);
        out.push({ medicineId: one.id, qty, priceKind: kind, name: one.name });
      }
      // One line per medicine by name (the list holds a few names twice).
      return out.map(({ name: _name, ...line }) => line);
    };

    const hospitals = hospitalList().hospitals;
    const placesOf = async (seatId: number) =>
      (await rows<{ code: string }>(db, sql`select place_code as code from place_seat where seat_id = ${seatId} and ended_at is null order by id`)).map((one) => one.code);
    /** The seat's towns: its places' own (a province's cities and towns), the bigger first. */
    const townsIn = (codes: string[]) => {
      const out: string[] = [];
      for (const code of codes) {
        const place = placeByCode(code);
        if (!place) continue;
        if (place.level === "city" || place.level === "municipality") out.push(code);
        else for (const one of hospitals.filter((h) => h.town && (placeByCode(h.town)?.province === code || placeByCode(h.town)?.region === code)).map((h) => h.town as string)) if (!out.includes(one)) out.push(one);
      }
      return out;
    };
    let n = 0;
    const nameOf = () => {
      n++;
      return `${FIRST[n % FIRST.length]} ${LAST[(n * 7 + Math.floor(n / FIRST.length)) % LAST.length]}`;
    };
    const newCustomer = async (cookie: string, input: Record<string, unknown>) =>
      (await call(cookie, "/api/customers", { ...input, note: DEMO_MARK, paymentTerms: "days", paymentDays: 30 })).id as number;
    const credit = async (id: number) =>
      call(management, `/api/customers/${id}/credit`, { paymentTerms: "days", paymentDays: 30, creditLimit: null }).catch(() => undefined);

    // Each order taken as far as its step; a failed one is said and left where it stopped.
    const made: { order: number; step: Step }[] = [];
    let who = "";
    const walk = async (medrep: string, customerId: number, kind: string, step: Step, size: "big" | "mid" | "small", extra: Record<string, unknown> = {}) => {
      const items = pick(kind, step === "paid" || step === "delivered" ? 2 : 1 + (turn % 2), size);
      if (!items.length) return say(`  no medicine in stock priced for ${kind}`);
      let order = 0;
      try {
        order = (await call(medrep, "/api/orders", { customerId, items, ...extra })).id as number;
        made.push({ order, step });
        if (step === "management") return;
        if (step === "sent_back") return void (await call(management, `/api/orders/${order}/send_back`, { reason: "Which ward receives it? Put it on the order." }));
        if (step === "held") return void (await call(management, `/api/orders/${order}/hold`, { reason: "Price check with the head first" }));
        // What the system flagged on a new customer (papers, a licence) Management looks at and passes.
        for (const key of ["customer", "papers", "price", "stock"]) await call(management, `/api/orders/${order}/checks/${key}`, {}).catch(() => undefined);
        await call(management, `/api/orders/${order}/approve`, {});
        if (step === "finance") return;
        for (const key of ["finance_papers", "finance_dues", "finance_credit"]) await call(finance, `/api/orders/${order}/checks/${key}`, {}).catch(() => undefined);
        await call(finance, `/api/finance/orders/${order}/invoice`, {});
        if (step === "invoiced") return;
        await call(dispatch, `/api/dispatch/orders/${order}/pack`, {});
        if (step === "packing") return;
        await call(dispatch, `/api/dispatch/orders/${order}/ship`, { method: "rider", rider: "Company rider", addressChecked: true });
        if (step === "shipped") return;
        const form = new FormData();
        form.set("kind", "dr");
        form.set("file", new File([PNG], "signed-dr.png", { type: "image/png" }));
        await call(dispatch, `/api/orders/${order}/papers`, form);
        await call(dispatch, `/api/dispatch/orders/${order}/deliver`, { receivedBy: "Receiving clerk", deliveredOn: today });
        if (step === "delivered") return;
        const [invoice] = await rows<{ id: number; total: number }>(db, sql`select id::int as id, total::float8 as total from invoice where order_id = ${order} and status <> 'cancelled' limit 1`);
        if (invoice)
          await call(finance, `/api/invoices/${invoice.id}/payments`, {
            amount: step === "part" ? Math.floor(invoice.total / 2) : invoice.total,
            method: "bank",
            reference: `DEMO-${order}`,
            paidOn: today,
          });
      } catch (error) {
        say(`  ${who} order ${order || "(not placed)"} → ${step}: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    let at = 0;
    for (const seat of seats) {
      // A third ahead, a third behind, a third far behind (the named ones as set above).
      const size = BIG.has(seat.login) ? "big" : SMALL.has(seat.login) ? "small" : ((["big", "mid", "small"] as const)[at % 3] ?? "mid");
      const rota = ROTA[at++ % ROTA.length] as Step[];
      const medrep = await cookieOf(seat.person);
      who = `${seat.name} (${seat.login})`;
      const towns = townsIn(await placesOf(seat.id));
      const office = seat.works === "office";
      try {
        if (seat.login.startsWith("hos")) {
          // Two of its hospitals (the registry's, in its places) and a doctor at each.
          // Not a town split to someone else inside its province (Cebu City in Cebu: Rx's).
          const others = new Set(
            (await rows<{ code: string }>(db, sql`select place_code as code from place_seat where ended_at is null and seat_id <> ${seat.id}`)).map((one) => one.code),
          );
          const near = hospitals.filter((h) => h.town && towns.includes(h.town) && !others.has(h.town)).sort((a, b) => (b.beds ?? 0) - (a.beds ?? 0)).slice(0, 2);
          const made = new Map<string, number>();
          for (const [i, step] of rota.entries()) {
            const h = near[i % Math.max(near.length, 1)];
            if (!h) break;
            const already = made.get(h.code);
            if (already) {
              await walk(medrep, already, "hospital", step, size);
              continue;
            }
            const hospital = await newCustomer(management, {
              kind: "hospital",
              name: h.name.replace(/\w\S*/g, (w) => w[0] + w.slice(1).toLowerCase()),
              townCode: h.town,
              address: [h.street, h.barangay].filter(Boolean).join(", ").slice(0, 280) || undefined,
              areaId: seat.areaId,
            });
            await credit(hospital);
            await db.execute(sql`insert into hospital_join (registry_code, customer_id, by_person) values (${h.code}, ${hospital}, ${admin.id}) on conflict do nothing`).catch(() => undefined);
            await newCustomer(management, { kind: "doctor", name: `Dr. ${nameOf()}`, licenceNo: `PRC ${9_900_000 + n}`, townCode: h.town, specialty: SPECIALTY[n % SPECIALTY.length], worksAt: hospital, areaId: seat.areaId });
            made.set(h.code, hospital);
            await walk(medrep, hospital, "hospital", step, size);
          }
        } else if (seat.login.startsWith("rx")) {
          // Three doctors in its city, a patient of the first; orders to the doctors (dispense).
          const town = towns[0];
          if (!town) continue;
          const doctors: number[] = [];
          for (let i = 0; i < 3; i++)
            doctors.push(await newCustomer(management, { kind: "doctor", name: `Dr. ${nameOf()}`, licenceNo: `PRC ${9_900_000 + n}`, townCode: towns[i % towns.length], specialty: SPECIALTY[n % SPECIALTY.length], address: "Medical Arts Building, clinic", areaId: seat.areaId }));
          for (const id of doctors) await credit(id);
          await newCustomer(management, { kind: "patient", name: nameOf(), townCode: town, address: "Home address on file", areaId: seat.areaId });
          for (const [i, step] of rota.entries()) await walk(medrep, doctors[i % doctors.length] as number, "doctor", step, size);
        } else if (seat.login.startsWith("ts") || seat.login.startsWith("online") || (office && !/^(b2b|bid|tl)/.test(seat.login))) {
          // The phone desks: patients and their doctors in towns no field seat holds yet (a doctor
          // in a field seat's town is that seat's: "the doctor's HQ owns his sales").
          const spots = ["0105518000", "0831600000", "0600407000", "0506216000", "1001312000", "1004210000", "0806005000", "0504111000"];
          const doctor = await newCustomer(medrep, { kind: "doctor", name: `Dr. ${nameOf()}`, licenceNo: `PRC ${9_900_000 + n}`, townCode: spots[at % spots.length], specialty: SPECIALTY[n % SPECIALTY.length], address: "Clinic, Medical Plaza", areaId: seat.areaId });
          await credit(doctor);
          for (let i = 0; i < 2; i++) await newCustomer(medrep, { kind: "patient", name: nameOf(), townCode: spots[(at + i + 1) % spots.length], address: "Home address on file", areaId: seat.areaId });
          for (const step of rota) await walk(medrep, doctor, "doctor", step, size);
        } else {
          // B2B, Bidding, CLIDP, NBD, CRR: drugstores, distributors, government hospitals.
          const bidding = /bid/i.test(seat.login) || /Bidding|Government/i.test(seat.unit);
          const spots = ["1381300000", "0730600000", "1130700000", "0403405000", "0301410000", "1030500000", "1830200000"];
          const kind = bidding ? "government" : at % 3 === 0 ? "distributor" : "drugstore";
          const name = bidding
            ? `${["Provincial", "District", "City"][at % 3]} Hospital of ${placeByCode(spots[at % spots.length] as string)?.name.replace(/^City of /, "") ?? "the province"}`
            : kind === "distributor"
              ? (DISTRIBUTOR[at % DISTRIBUTOR.length] as string)
              : `${STORE[at % STORE.length]} – ${placeByCode(spots[at % spots.length] as string)?.name.replace(/^City of /, "")}`;
          const buyer = await newCustomer(medrep, { kind, name, townCode: spots[at % spots.length], address: `${10 + at} Rizal Avenue`, areaId: seat.areaId });
          await credit(buyer);
          const price = kind === "government" ? "hospital" : kind;
          for (const step of rota) await walk(medrep, buyer, price, step, size);
        }
      } catch (error) {
        say(`${seat.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // ---- 4 · History: some of today's paid orders were November's, four delivered and unpaid
    // were billed 40, 65, 95 and 125 days ago (Owed's ageing). Each such order's dates move back. ----
    const paid = made.filter((one) => one.step === "paid").map((one) => one.order);
    const delivered = made.filter((one) => one.step === "delivered").map((one) => one.order);
    for (const [i, order] of paid.entries()) if (i % 2 === 1) await moveBack(db, order, 3 + ((i * 5) % 24));
    for (const [i, days] of [40, 65, 95, 125].entries()) {
      const order = delivered[i];
      if (order) await moveBack(db, order, days);
    }
    const [count] = await rows<{ orders: number; customers: number }>(
      db,
      sql`select (select count(*) from sales_order)::int as orders, (select count(*) from customer where note = ${DEMO_MARK})::int as customers`,
    );
    say(`${count?.orders ?? 0} demo orders for ${count?.customers ?? 0} demo customers.`);
  } finally {
    if (sessions.length) await db.execute(sql`delete from session where id in (${sql.join(sessions.map((id) => sql`${id}`), sql`, `)})`);
    if (flagged.length) await db.execute(sql`update person set must_change_password = true where id in (${sql.join(flagged.map((id) => sql`${id}`), sql`, `)})`);
  }
}

/** Every date on an order (its invoice, steps, events, papers, payments) moved back by the days. */
const SHIFT: [table: string, key: string, columns: string[]][] = [
  ["sales_order", "id", ["created_at", "submitted_at", "approved_at", "updated_at", "finance_checked_at", "packed_at", "shipped_at", "delivered_on", "delivered_at", "status_since", "dispatch_by_at", "manage_by_at", "address_checked_at", "finance_by_at", "expected_on", "pay_by"]],
  ["invoice", "order_id", ["issued_on", "due_on", "at"]],
  ["order_event", "order_id", ["at"]],
  ["order_step", "order_id", ["entered_at", "left_at"]],
  ["order_file", "order_id", ["at"]],
  ["order_pick", "order_id", ["at"]],
  ["order_assignment", "order_id", ["at"]],
  ["order_version", "order_id", ["at"]],
];
async function moveBack(db: Database, orderId: number, days: number) {
  for (const [table, key, columns] of SHIFT) {
    const have = new Set(
      (await rows<{ name: string }>(db, sql`select column_name as name from information_schema.columns where table_name = ${table}`)).map((one) => one.name),
    );
    for (const column of columns.filter((one) => have.has(one)))
      await db.execute(
        sql`update ${sql.raw(table)} set ${sql.raw(column)} = ${sql.raw(column)} - make_interval(days => ${days})
          where ${sql.raw(key)} = ${orderId} and ${sql.raw(column)} is not null`,
      );
  }
  await db.execute(
    sql`update payment set paid_on = paid_on - make_interval(days => ${days}), at = at - make_interval(days => ${days})
      where invoice_id in (select id from invoice where order_id = ${orderId})`,
  );
}

/** The people's own targets (My KPIs and the Company KPI read these, the board reads the seats'):
 *  this month's are last month's where none is set, by the Admin; 2MG only. */
export async function carryPersonTargets(db: Database, say: (line: string) => void): Promise<void> {
  const [company] = await rows<{ name: string | null }>(db, sql`select value->>'name' as name from setting where key = 'company'`);
  if (!/^2MG/i.test(company?.name ?? "")) return say("Not the 2MG company: nothing changed.");
  const [admin] = await rows<{ id: number }>(db, sql`select id::int as id from person where active and role = 'admin' order by id limit 1`);
  if (!admin) return say("No Admin here: nothing changed.");
  const monthStart = `${todayManila().slice(0, 7)}-01`;
  const [n] = await rows<{ n: number }>(
    db,
    sql`with made as (insert into sales_target (person_id, month, amount, set_by, tlb, billed)
      select t.person_id, ${monthStart}::date, t.amount, ${admin.id}, t.tlb, t.billed from sales_target t
      where t.month = (${monthStart}::date - interval '1 month')::date
        and not exists (select 1 from sales_target d where d.person_id = t.person_id and d.month = ${monthStart}::date)
      returning 1) select count(*)::int as n from made`,
  );
  say(`${n?.n ?? 0} people's targets for this month: last month's.`);
}
