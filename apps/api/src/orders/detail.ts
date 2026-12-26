// Orders, one order in full. Re-exported by ./service.ts.
import { missingOf } from "../customers/service";
import { type Database, rows } from "../db/index";
import { customerCredit } from "../finance/credit";
import { duesSql } from "../finance/dues";
import { completedLineNow } from "../finance/rules";
import { moneyOf, orderMoney } from "../finance/service";
import { Refusal } from "../http";
import { todayManila } from "../inventory/rules";
import { day, iso, warehouses } from "../inventory/service";
import { loginDomain } from "../org/service";
import type { Role } from "../people/roles";
import { quotationOfOrder } from "../quotations/link";
import { hqOf, hqOfName } from "../team/hq-name";
import type { CustomerPaperKind, Me, OrderDetail, OrderPaper, OrderPick, OrderStage, OrderStatus, OrderVersion } from "../types";
import { asksOf, leadsUp } from "./asks";
import { approverSql, caseColumns, roleWord, warehouseFill } from "./board";
import { passMinutes } from "./clock";
import { type OrderCheckKey, addPaper, writesGl } from "./papers";
import { VERSION_LABEL } from "./placing";
import { findingsOf, itemsOf } from "./reading";
import { ORDER_MANAGE_ROLES, PAPER_LABEL, STAGES, STATUS_LABEL, invoiceFromLabel, lastingPapersOf, mayAddPaper, orderActions, orderCan, paperList, resumeChoices } from "./rules";
import { SHOWN_CHANNEL, TAKE_BACK_MINUTES, actedSql, beforeDispatch, inTeamSql, labelled, paidInSql, restorableSql, returningSql, rowColumns, rowJoins, seen, sentBackColumns, takeBackSql, team } from "./scope-sql";
import { shortLines } from "./stock-wait";
import { sql } from "drizzle-orm";

export async function orderDetail(db: Database, me: Me, id: number): Promise<OrderDetail> {
  const [order] = await rows<
    Omit<OrderDetail["order"], "statusLabel" | "invoiceFromLabel" | "hq"> & {
      /** The territory of the seat it was placed from (none for a lead's seat), for its HQ. */
      seatArea: string | null;
      raisedById: number;
      medrepId: number;
      licenceExpired: boolean;
      creditLimit: number | null;
      gl: boolean;
      undoable: boolean;
      approverId: number | null;
      restorable: boolean;
      paidIn: boolean;
      team: boolean;
      /** Management has acted on it (decision 13: no withdrawing then). */
      acted: boolean;
      waitingSince: string | null;
      waitingBy: string | null;
      licenceOwner: string | null;
      ltoType: string | null;
      licenceIssued: string | null;
      customerPapers: CustomerPaperKind[];
      /** The customer bought before: not a new customer (29 Nov). */
      returning: boolean;
    }
  >(
    db,
    sql`${team(me)} select ${rowColumns}, ${caseColumns}, ${returningSql} as returning, c.kind as "customerKind", c.code as "customerCode", c.city as "customerCity", c.review as "customerReview",
        -- Who the customer is, for Management's check of a new one (23 Nov): its phone, who added it and when.
        c.phone as "customerPhone", (select ap.name from person ap where ap.id = c.added_by) as "customerAddedBy",
        to_char(c.created_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as "customerAddedOn",
        coalesce(c.licence_expires < (now() at time zone 'Asia/Manila')::date, false) as "licenceExpired",
        c.licence_no as "licenceNo", ${day("c.licence_expires")} as "licenceExpires", c.tin,
        o.no_proof_reason as "noProofReason", o.no_proof_note as "noProofNote", ${approverSql} as "approverId",
        o.source, o.stock_reason as "stockReason", ${inTeamSql(me)} as team,
        c.licence_owner as "licenceOwner", c.lto_type as "ltoType", ${day("c.licence_issued")} as "licenceIssued",
        (select coalesce(array_agg(distinct f.kind), '{}') from customer_file f where f.customer_id = c.id and f.active) as "customerPapers",
        (select ap.name from person ap where ap.id = ${approverSql}) as "approverName",
        (o.finance_checked_by = ${me.id} and o.status = 'ready_for_dispatch' and coalesce(o.points_used, 0) = 0
          and now() - o.finance_checked_at <= interval '90 seconds') as undoable,
        (select coalesce(json_agg(json_build_object('id', f.id, 'name', f.name) order by f.id), '[]'::json)
          from order_file f where f.order_id = o.id and f.active and f.hold_event_id is not null
            and o.status in ('on_hold', 'exception')
            and f.hold_event_id = (select max(g.hold_event_id) from order_file g where g.order_id = o.id and g.active))
          as "holdProofs",
        raiser.name as "raisedBy", o.raised_by::int as "raisedById", o.medrep_id::int as "medrepId", rep.role as "sellerRole",
        case when o.sold_as like '%@%' then o.sold_as else o.sold_as || '@' || ${loginDomain()} end as "soldAs", o.covered,
        (select sa.name from seat ss join area sa on sa.id = ss.area_id where ss.id = o.seat_id and not ss.lead) as "seatArea",
        ${SHOWN_CHANNEL} as channel, a.name as area,
        o.payment_terms as "paymentTerms", o.payment_days::int as "paymentDays",
        o.delivery_address as "deliveryAddress", o.receiver, o.receiver_phone as "receiverPhone", o.note,
        o.customer_po as "customerPo", o.invoice_from as "invoiceFrom", o.doctor_id::int as "doctorId", doc.name as doctor, o.doctor_area_id::int as "doctorAreaId",
        ${day("o.expected_on")} as "expectedOn", o.warehouse_id::int as "warehouseId", w.name as warehouse,
        o.held_from as "heldFrom", ${iso("o.submitted_at")} as "submittedAt", ${iso("o.approved_at")} as "approvedAt",
        approver.name as "approvedBy", c.credit_limit::bigint::float8 as "creditLimit", o.held_role as "heldRole",
        ${iso("o.papers_checked_at")} as "papersCheckedAt", (select pc.name from person pc where pc.id = o.papers_checked_by) as "papersCheckedBy",
        o.delivery_method as "deliveryMethod", o.courier, o.tracking, o.tracking_wait as "trackingWait", o.rider,
        ${iso("o.packed_at")} as "packedAt", packer.name as "packedBy", ${iso("o.shipped_at")} as "shippedAt", shipper.name as "shippedBy",
        ${day("o.delivered_on")} as "deliveredOn", deliverer.name as "deliveredBy", o.received_by as "receivedBy",
        o.division, o.sub_division as "subDivision", o.payment_term as "paymentTerm", o.finance_check as "financeCheck",
        ${sentBackColumns}, ${iso("o.sent_back_at")} as "sentBackAt",
        case when ${takeBackSql} then ${iso(`(o.approved_at + make_interval(mins => ${TAKE_BACK_MINUTES}))`)} end as "takeBackUntil",
        case when o.relief_kind is not null then json_build_object('kind', o.relief_kind, 'idNo', o.relief_id_no, 'name', o.relief_name) end as relief,
        o.order_type as type, o.headquarter, o.no_rx_reason as "noRxReason",
        (select json_build_object('leadId', gc.id, 'agency', gc.agency, 'sentOn', to_char(gc.claim_sent_on, 'YYYY-MM-DD'), 'ref', gc.claim_ref)
          from lead gc where gc.order_id = o.id and gc.road = 'gl' order by gc.id desc limit 1) as "glClaim",
        o.gl_number as "glNumber", o.gl_amount::bigint::float8 as "glAmount", (select gp.name from person gp where gp.id = o.gl_set_by) as "glSetBy",
        ${restorableSql} as restorable, ${paidInSql} as "paidIn", ${iso("o.waiting_stock_at")} as "waitingSince",
        (select wp.name from person wp where wp.id = o.waiting_stock_by) as "waitingBy", ${actedSql} as acted
      from sales_order o ${rowJoins}
      join person raiser on raiser.id = o.raised_by
      left join channel ch on ch.id = o.channel_id
      left join area a on a.id = c.area_id
      left join warehouse w on w.id = o.warehouse_id
      left join person approver on approver.id = o.approved_by
      left join person packer on packer.id = o.packed_by
      left join person shipper on shipper.id = o.shipped_by
      left join person deliverer on deliverer.id = o.delivered_by
      left join customer doc on doc.id = o.doctor_id
      where o.id = ${id} and ${seen(me)}`,
  );
  if (!order)
    throw new Refusal(404, "not_found", "That order isn't one of yours, or it doesn't exist.");
  const [items, events, places, papers, money, owes, picks, steps, versions] = await Promise.all([
    itemsOf(db, [id]),
    rows<{
      id: number;
      kind: string;
      stage: OrderStage | null;
      message: string;
      by: string;
      role: Role;
      channel: string | null;
      at: string;
    }>(
      db,
      sql`select e.id::int as id, e.kind, e.stage, e.message, p.name as by, p.role,
          (select ch.code from channel ch where ch.id = p.channel_id) as channel, ${iso("e.at")} as at
        from order_event e join person p on p.id = e.by_person
        where e.order_id = ${id} order by e.at, e.id`,
    ),
    warehouses(db),
    rows<Omit<OrderPaper, "kindLabel">>(
      db,
      sql`select f.id::int as id, f.kind, f.name, f.mime, f.size::int as size, p.name as by, ${iso("f.at")} as at
        from order_file f join person p on p.id = f.by_person
        where f.order_id = ${id} and f.active and f.hold_event_id is null order by f.at, f.id`,
    ),
    orderMoney(db, id),
    moneyOf(db, [order.customerId], id),
    rows<OrderPick>(
      db,
      sql`select p.id::int as id, p.order_item_id::int as "itemId", medicine_label(m.name, m.strength) as medicine,
          p.batch_id::int as "batchId", b.batch_no as "batchNo", ${day("b.expires_on")} as "expiresOn", w.name as warehouse,
          p.qty::int as qty, m.pack_size::int as "packSize"
        from order_pick p join batch b on b.id = p.batch_id join medicine m on m.id = b.medicine_id join warehouse w on w.id = p.warehouse_id
        where p.order_id = ${id} and p.active order by p.order_item_id, b.expires_on, p.id`,
    ),
    rows<{ status: OrderStatus; enteredAt: string; leftAt: string | null; minutes: number }>(
      db,
      // A desk's time in office hours, the road's on the clock: Speed's rule, which the Homes count
      // with too (29 Nov, the full check: 2MG-500043 read "waiting 5h" on a Sunday).
      sql`select s.status, ${iso("s.entered_at")} as "enteredAt", ${iso("s.left_at")} as "leftAt",
          round(${passMinutes(sql`s.status`, sql`s.entered_at`, sql`coalesce(s.left_at, now())`)})::int as minutes
        from order_step s where s.order_id = ${id} order by s.entered_at, s.id`,
    ),
    rows<Omit<OrderVersion, "kindLabel" | "byRole"> & { role: Role | null; channel: string | null }>(
      db,
      sql`select v.n, v.kind, p.name as by, p.role, (select ch.code from channel ch where ch.id = p.channel_id) as channel,
          ${iso("v.at")} as at, v.why, v.total::float8 as total, v.lines
        from order_version v left join person p on p.id = v.by_person
        where v.order_id = ${id} order by v.n`,
    ),
  ]);
  const {
    seatArea,
    raisedById,
    medrepId,
    licenceExpired,
    creditLimit,
    gl,
    undoable,
    approverId,
    restorable,
    paidIn,
    team: inTeam,
    acted,
    waitingSince,
    waitingBy,
    licenceOwner,
    ltoType,
    licenceIssued,
    customerPapers,
    returning,
    ...shown
  } = order;
  const onFile = [...new Set(papers.map((paper) => paper.kind))];
  const who = {
    status: order.status,
    raisedBy: raisedById,
    medrepId,
    heldFrom: order.heldFrom,
    heldRole: order.heldRole,
    leadId: order.leadId,
    takeBack: Boolean(order.takeBackUntil),
    approverId,
    restorable,
    team: inTeam,
    acted,
    gl: order.type === "gl",
  };
  const can = orderActions(me, who);
  const held = order.status === "on_hold" || order.status === "exception";
  const found = findingsOf(
    items,
    {
      review: order.customerReview,
      licenceExpired,
      kind: order.customerKind,
      terms: order.paymentTerms,
      papers: onFile,
      patientOrder: order.patientOrder,
      website: order.website && order.type === "patient",
      returning,
      samePo: order.samePo,
    },
    // What the customer owes counts until the order is past Finance (its own invoice, made when
    // Management approved it, left out).
    beforeDispatch(order)
      ? { owes: owes.get(order.customerId), creditLimit, total: order.total }
      : undefined,
    { used: order.pointsUsed ?? 0, total: order.total },
  );
  return {
    order: {
      ...labelled(shown),
      // Delivered and paid is complete; delivered with money still owed says just that.
      ...(shown.status === "completed" && money.invoice?.status === "paid"
        ? { statusLabel: "Completed" }
        : {}),
      invoiceFromLabel: invoiceFromLabel(order.invoiceFrom),
      // The HQ it was placed from, before the MedRep's name, as on the order cards (PLAN 268).
      hq: seatArea ? hqOf(seatArea, order.medrep) : null,
      // The HQ it counts for, kept on the order in the words of its day: the seller's own HQ said by
      // today's name (20 Dec, the practical walk: "Taguig · Kevin Sean Apid" placed it, "HQ SL NORTH"
      // one line up, the same HQ before the Territory Map named it). Another HQ (a doctor's) as kept.
      ...(seatArea && order.headquarter && order.headquarter === hqOfName(seatArea, order.medrep)
        ? { headquarter: hqOf(seatArea, order.medrep) }
        : {}),
      customerMissing: missingOf(
        {
          kind: order.customerKind,
          tin: order.tin,
          licenceOwner,
          licenceNo: order.licenceNo,
          ltoType,
          licenceIssued,
          licenceExpires: order.licenceExpires,
        },
        customerPapers,
      ),
    },
    items: items.map(({ orderId: _orderId, ...item }) => item),
    asks: await asksOf(db, me, id),
    askUp:
      ORDER_MANAGE_ROLES.includes(me.role) && !["cancelled", "completed"].includes(order.status)
        ? await leadsUp(db, medrepId)
        : null,
    versions: versions.map(({ role, channel, ...version }) => ({
      ...version,
      kindLabel: VERSION_LABEL[version.kind],
      byRole: role ? roleWord(role, channel) : null,
    })),
    papers: papers.map((paper) => ({ ...paper, kindLabel: PAPER_LABEL[paper.kind] })),
    paperList: paperList(
      {
        kind: order.customerKind,
        terms: order.paymentTerms,
        days: order.paymentDays,
        patient: order.customerKind === "patient" || order.patientOrder,
        website: order.website && order.type === "patient",
        rx: items.some((item) => item.rx),
        source: order.source,
        type: order.type,
        division: order.division,
        noRxReason: order.noRxReason,
      },
      onFile,
      lastingPapersOf(order.customerKind, customerPapers),
    ),
    findings: found,
    // "Paid" counts only while the invoice is paid: a payment taken off un-pays it.
    // "Paid" and "Completed" count only while the invoice is paid: a payment taken off un-pays it.
    stages: STAGES.map((stage) => ({
      ...stage,
      at:
        (stage.key === "paid" || stage.key === "completed") && money.invoice?.status !== "paid"
          ? null
          : (events.findLast((event) => event.stage === stage.key)?.at ?? null),
    })),
    // The completed line in today's words: "settled: ₱X let go" where a letter's rest was let go (29 Nov).
    events: events.map(({ role, channel, ...event }) => ({ ...event, message: completedLineNow(event.message, money.invoice?.letGo ?? 0), byRole: roleWord(role, channel) })),
    steps: steps.map((step) => ({ ...step, label: STATUS_LABEL[step.status] })),
    warehouses: places,
    // The checks Management has approved one by one (19 Nov), with who and when.
    checksApproved: await rows<{ key: OrderCheckKey; by: string; at: string }>(
      db,
      sql`select k.check_key as key, p.name as by, ${iso("k.at")} as at
        from order_check k join person p on p.id = k.by_person where k.order_id = ${id} order by k.at`,
    ),
    // Management lets a held order go on from where it stopped, or an earlier desk.
    resumeTo:
      can.resume && (ORDER_MANAGE_ROLES.includes(me.role) || approverId === me.id)
        ? resumeChoices({
            heldFrom: order.heldFrom,
            terms: order.paymentTerms,
            financeCheck: order.financeCheck,
            leadId: order.leadId,
            paidIn,
          }).map((status) => ({ status, label: STATUS_LABEL[status] }))
        : [],
    waitingStock:
      held && waitingSince
        ? { since: waitingSince, by: waitingBy, short: await shortLines(db, id) }
        : null,
    dues: {
      ...(
        await rows<{ owed: number; overdue: number; days: number; zoho: number }>(
          db,
          sql`select coalesce(sum(dd.balance) filter (where not dd.cod_waiting), 0)::float8 as owed,
              coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late > 0), 0)::float8 as overdue,
              coalesce(max(dd.late) filter (where not dd.on_delivery and dd.late > 0), 0)::int as days,
              coalesce(sum(dd.balance) filter (where dd.source <> 'crm' and not dd.cod_waiting), 0)::float8 as zoho
            from ${duesSql(todayManila())} dd where dd.customer_id = ${order.customerId} and dd.order_id is distinct from ${id} and not dd.gl_waiting`,
        )
      )[0] ?? { owed: 0, overdue: 0, days: 0, zoho: 0 },
      creditLimit,
      credit: (await customerCredit(db, order.customerId)).total,
    },
    warehouseFill: can.approve ? await warehouseFill(db, id) : null,
    // The quotation it was made from, if any (docs/PLAN.md 38).
    quotation: await quotationOfOrder(db, id),
    money,
    picks,
    can: {
      ...can,
      addPaper: mayAddPaper(me, who, "po"),
      addProof: mayAddPaper(me, who, "payment_proof"),
      addDr: mayAddPaper(me, who, "dr"),
      // Finance records the money received, an Online case's order's too (19 Nov). Not while an
      // advance order waits for Finance's payment check: the money comes in there.
      recordPayment:
        orderCan(me).finance &&
        money.invoice?.status === "open" &&
        order.status !== "finance_check" &&
        !(held && order.heldFrom === "finance_check"),
      waitStock: can.hold && (await shortLines(db, id)).length > 0,
      undoConfirm: orderCan(me).finance && Boolean(undoable),
      // Only PAP writes a guarantee letter's number and amount (29 Nov, decision 12).
      glLetter: order.type === "gl" && order.status !== "cancelled" && writesGl(me),
    },
  };
}
