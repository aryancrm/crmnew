// One medicine: its stock by warehouse and batch, every price, what is coming, what moved.
// Aryan kept this layout (15 Nov): the prices and promos sit at the top of the right column so
// they are seen without scrolling.

import type { MedicineDetail } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, ClipboardCheck, Megaphone, PackagePlus, Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import {
  CountDialog,
  MedicineDialog,
  MoveDialog,
  NewsDialog,
  PricesDialog,
  OfferDialog,
  PromoDialog,
  ReceiveDialog,
} from "./dialogs";
import { BatchPopup } from "./batch-popup";
import { NewsList } from "./news";
import { PickOne } from "../combo-pick";
import {
  Button,
  Card,
  count,
  dayLabel,
  daysBetween,
  Facts,
  inPacks,
  PageHead,
  PageState,
  Pill,
  Problem,
  packPrice,
  peso,
  timeLabel,
  useAction,
} from "../ui";
import { StatusPill } from "./inventory";
import { EmptyState, NoInvoicesArt } from "../no-results";
import { medicineLabel } from "./names";

type Line = MedicineDetail["batches"][number];
type Open =
  | { kind: "receive" | "move" | "edit" | "prices" | "promo" | "offer" | "news" }
  | { kind: "count"; line?: Line }
  | { kind: "batch"; batchId: number }
  | null;

const VAT = { exempt: "VAT exempt", vat12: "VAT 12%", zero: "Zero-rated" };
const MOVE: Record<string, string> = {
  receive: "Received",
  move_out: "Moved out",
  move_in: "Moved in",
  count: "Stock count",
  deliver: "Packed for an order",
  return: "Back from an order",
  sample_out: "Samples to a rep",
};

/** A promo or an offer, one button (16 Dec, Aryan: Edit had Details, Prices, Promo, Buy X Take Y
 *  as four tabs, "what is this?"): what kind is picked first, its form under it. */
function DealKinds({ now, onPick }: { now: "promo" | "offer"; onPick: (kind: "promo" | "offer") => void }) {
  const kinds = [
    { kind: "promo" as const, title: "A lower price for everyone", sub: "For some days: every order takes it by itself" },
    { kind: "offer" as const, title: "Buy X, take Y free · or a price for one kind of buyer", sub: "Doctors, hospitals, patients…" },
  ];
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {kinds.map((one) => (
        <button
          key={one.kind}
          type="button"
          aria-pressed={one.kind === now}
          onClick={() => onPick(one.kind)}
          className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${one.kind === now ? "border-brand bg-brand-tint ring-2 ring-brand/20" : "border-slate-200 hover:bg-slate-50"}`}
        >
          <div className="text-[13.5px] font-semibold text-slate-900">{one.title}</div>
          <div className="text-[12px] text-slate-500">{one.sub}</div>
        </button>
      ))}
    </div>
  );
}

export function Medicine() {
  const id = Number(useParams().id);
  const query = useQuery({
    queryKey: ["inventory", "medicine", id],
    queryFn: () => api<MedicineDetail>(`/api/inventory/medicines/${id}`),
  });
  const queries = useQueryClient();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  // Opened from Adjustments' or Transfers' start button with the work named (?do=count / ?do=move):
  // the count or the move opens at once, where it led only to the stock list before (7 Dec).
  const [params, setParams] = useSearchParams();
  const asked = params.get("do");
  const ready = query.data;
  useEffect(() => {
    if (!ready || !asked) return;
    if (ready.can.stock && ready.batches.length > 0) {
      if (asked === "count") setOpen({ kind: "count" });
      if (asked === "move" && ready.warehouses.length > 1) setOpen({ kind: "move" });
    }
    setParams({}, { replace: true });
  }, [ready, asked, setParams]);

  const data = query.data;
  if (!data) return <PageState query={query} what="this medicine" />;
  const { medicine, can, warehouses, today } = data;
  const place = (warehouseId: number) =>
    warehouses.find((warehouse) => warehouse.id === warehouseId)?.name ?? "";
  const sellableIn = (warehouseId: number) =>
    data.batches
      .filter((line) => line.warehouseId === warehouseId && line.state !== "expired")
      .reduce((sum, line) => sum + line.qty, 0);
  const expiringSoon = data.batches.some((line) => line.state === "soon");
  const promoNow = data.promos.find((promo) => promo.state === "now");
  /** Promos and offers running today, counted together (a promo of either kind). */
  const runningDeals =
    data.promos.filter((promo) => promo.state === "now").length + data.offers.filter((offer) => offer.state === "now").length;
  const size = medicine.packSize ?? 1;
  const piece = medicine.unit ?? "piece";
  const choice = [{ id: medicine.id, name: medicine.name, strength: medicine.strength ?? null }];

  async function endOffer(offerId: number) {
    await api(`/api/inventory/offers/${offerId}/end`, { method: "POST" }).catch(() => undefined);
    await queries.invalidateQueries({ queryKey: ["inventory"] });
  }
  async function endPromo(promoId: number) {
    await api(`/api/inventory/promos/${promoId}/end`, { method: "POST" }).catch(() => undefined);
    await queries.invalidateQueries({ queryKey: ["inventory"] });
  }

  return (
    <div className="mx-auto flex max-w-[88rem] flex-col gap-4">
      <PageHead
        title={medicineLabel(medicine.name, medicine.strength)}
        tags={
          <>
            <StatusPill row={{ status: data.status, expiringSoon }} />
            {/* Archived, never deleted: off every list, its history kept (29 Nov, decision 15). */}
            {!medicine.active && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                Archived · off the lists
              </span>
            )}
          </>
        }
        // One way back: the bar above the title already goes to Medicines & stock (29 Nov, the walk:
        // "Back" and "All medicines" both went there).
        sub={medicine.sku ?? medicine.code}
        actions={
          <>
            {can.stock && (
              <>
                <Button variant="primary" onClick={() => setOpen({ kind: "receive" })}>
                  <PackagePlus size={16} aria-hidden="true" /> Add stock (not bought)
                </Button>
                <Button
                  onClick={() => setOpen({ kind: "move" })}
                  disabled={data.batches.length === 0 || warehouses.length < 2}
                >
                  <ArrowLeftRight size={16} aria-hidden="true" /> Transfer
                </Button>
                <Button onClick={() => setOpen({ kind: "news" })}>
                  <Megaphone size={16} aria-hidden="true" /> Post news
                </Button>
              </>
            )}
            {can.catalogue && (
              <Button onClick={() => setOpen({ kind: "edit" })}>
                <Pencil size={16} aria-hidden="true" /> Edit details
              </Button>
            )}
          </>
        }
      >
        <Facts
          rows={[
            ["SKU", medicine.sku ?? medicine.code],
            ["Pack", medicine.pack],
            ["Form", medicine.form],
            ["Type", medicine.rx ? "Prescription" : "Over the counter"],
            [
              "Storage",
              medicine.coldBox
                ? "Cold-chain box: priced by Management on each order"
                : medicine.coldChain
                  ? "Cold chain (packed cold)"
                  : "Room temperature",
            ],
            ["VAT", VAT[medicine.vat]],
            // Never given as a sample (an antimicrobial; a non-medicine, 29 Nov, decision 15).
            ["Samples", medicine.noSamples ? "Never given as a sample (still sold, still a gift)" : null],
            // The low-stock level shows once, beside the stock it is compared with (28 Nov, the walk:
            // it was here and in the figures below).
          ]}
        />
      </PageHead>

      <Card className="flex flex-col gap-4 p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {/* On the shelf and free to sell are two figures: what orders already took is not free
              (this read "Free to sell 375" with 310 of them promised, 23 Nov). */}
          <Figure
            label={`Physically available${data.promised > 0 ? ` · after ${count(data.promised)} promised to ${count(data.promisedOrders)} ${data.promisedOrders === 1 ? "order" : "orders"}` : ""}`}
            value={count(data.free)}
            strong
            tone={data.promised > data.total ? "bad" : undefined}
          />
          <Figure
            label={`On the shelf${size > 1 ? ` · ${inPacks(data.total, size) || "0 packs"}` : ""}`}
            value={count(data.total)}
          />
          {/* Only the warehouses that hold it (14 Dec: ten boxes, eight of them 0); none at all says so. */}
          {/* A pharmacy's stock is not ours to sell from: it shows in At pharmacies, by pharmacy (16 Dec). */}
          {warehouses.filter((warehouse) => warehouse.kind !== "consignment" && sellableIn(warehouse.id) > 0).map((warehouse) => (
            <Figure
              key={warehouse.id}
              label={`${warehouse.name}${warehouse.kind === "held" ? " · not for sale" : ""}${inPacks(sellableIn(warehouse.id), size) ? ` · ${inPacks(sellableIn(warehouse.id), size)}` : ""}`}
              value={count(sellableIn(warehouse.id))}
            />
          ))}
          {(data.atPharmacies?.length ?? 0) > 0 && <AtPharmacies list={data.atPharmacies ?? []} total={data.consigned ?? 0} />}
          {/* Its FDA registration as Regulatory keeps it (19 Dec: read nowhere else before). */}
          {data.registration && (
            <Figure
              label={`FDA registration${data.registration.number ? ` · ${data.registration.number}` : ""}`}
              value={
                data.registration.flag === "expired"
                  ? `Expired ${dayLabel(data.registration.validUntil ?? "")}`
                  : data.registration.validUntil
                    ? `Valid to ${dayLabel(data.registration.validUntil)}${data.registration.flag ? ` · ${data.registration.daysLeft} days left` : ""}`
                    : REGISTRATION_STATUS[data.registration.status] ?? data.registration.status
              }
              tone={data.registration.flag === "expired" || data.registration.flag === "urgent" ? "bad" : undefined}
            />
          )}
          {data.expired > 0 && (
            <Figure label="Expired, on the shelf" value={count(data.expired)} tone="bad" />
          )}
          {/* The level typed, else the one worked out from its sales (1 Dec: stock automated). */}
          <Figure
            label={
              medicine.reorderLevel > 0
                ? "Low-stock level"
                : (data.levelNow ?? 0) > 0
                  ? "Low-stock level · from its sales (45 days of the last 90)"
                  : "Low-stock level: none typed, no sales lately"
            }
            value={medicine.reorderLevel > 0 ? count(medicine.reorderLevel) : (data.levelNow ?? 0) > 0 ? count(data.levelNow ?? 0) : "—"}
          />
        </div>

        {/* Which orders hold the promised pieces (the old system's Committed Stock Details). */}
        {data.promisedTo.length > 0 && (
          <details className="border-t border-slate-100 pt-2 text-[13px]">
            <summary className="cursor-pointer font-semibold text-slate-700">
              Promised to {count(data.promisedTo.length)} {data.promisedTo.length === 1 ? "order" : "orders"}: {count(data.promised)} pieces
            </summary>
            <ul className="mt-2 divide-y divide-slate-100">
              {data.promisedTo.map((one) => (
                <li key={one.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span className="min-w-0">
                    <Link to={`/orders/${one.id}`} className="font-semibold text-emerald-700 hover:underline">
                      {one.code}
                    </Link>{" "}
                    <span className="text-slate-700">{one.customer}</span>
                    <span className="text-xs text-slate-500"> · placed {dayLabel(one.placedOn)} · {one.status.replaceAll("_", " ")}</span>
                  </span>
                  <b className="tabular-nums">{count(one.qty)}</b>
                </li>
              ))}
            </ul>
          </details>
        )}
        {/* Pieces on quotations customers hold or accepted, with no sales order yet (PLAN 38): not
            held, so not taken off Free to sell, but what the shelf may be asked for soon. */}
        {data.quoted && data.quoted.qty > 0 && (
          <details className="border-t border-slate-100 pt-2 text-[13px]">
            <summary className={data.quoted.list.length > 0 ? "cursor-pointer font-semibold text-slate-700" : "list-none font-semibold text-slate-700"}>
              On {count(data.quoted.quotations)} open {data.quoted.quotations === 1 ? "quotation" : "quotations"}: {count(data.quoted.qty)} pieces
              <span className="font-normal text-slate-500"> · not held; held when the customer's order is placed</span>
            </summary>
            {data.quoted.list.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-100">
                {data.quoted.list.map((one) => (
                  <li key={one.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0">
                      <span className="font-semibold text-slate-800">{one.code}</span> <span className="text-slate-700">{one.customer}</span>
                      <span className="text-xs text-slate-500">
                        {" "}
                        · {one.status === "accepted" ? "accepted, order to come" : `with the customer, rates hold until ${dayLabel(one.validUntil)}`}
                      </span>
                    </span>
                    <b className="tabular-nums">{count(one.qty)}</b>
                  </li>
                ))}
              </ul>
            )}
          </details>
        )}
        {data.news.length > 0 && (
          <div className="border-t border-slate-100 pt-2">
            <NewsList news={data.news} canClose={can.stock} />
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[2_1_34rem] flex-col gap-4">
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 className="text-base font-bold">
                Batches <span className="text-xs font-normal text-slate-500">· press one for all of it</span>
              </h2>
              {can.stock && data.batches.length > 0 && (
                <Button small onClick={() => setOpen({ kind: "count" })}>
                  <ClipboardCheck size={15} aria-hidden="true" /> Stock count
                </Button>
              )}
            </div>
            {data.batches.length === 0 ? (
              <EmptyState title="Nothing on the shelf.">This medicine's batches show here once stock is received.</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                      <th className="border-b border-slate-200 py-2 pr-3">SKU · batch</th>
                      <th className="border-b border-slate-200 px-3 py-2">Warehouse</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">Pieces</th>
                      <th className="border-b border-slate-200 px-3 py-2">Expiry</th>
                      <th className="border-b border-slate-200 px-3 py-2">Came in</th>
                      {can.cost && <th className="border-b border-slate-200 py-2 pl-3 text-right">Cost of one</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.batches.map((line) => (
                      <tr
                        key={`${line.batchId}:${line.warehouseId}`}
                        // The whole row opens the batch's full record (16 Dec).
                        onClick={() => setOpen({ kind: "batch", batchId: line.batchId })}
                        title="Open this batch: where it came from, what it cost"
                        className="cursor-pointer border-b border-slate-100 last:border-b-0 hover:bg-slate-50"
                      >
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-brand-dark">{line.batchNo}</div>
                          {(medicine.sku ?? medicine.code) && <div className="font-mono text-[11px] text-slate-500">{medicine.sku ?? medicine.code}</div>}
                        </td>
                        <td className="px-3 py-2.5">{place(line.warehouseId)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{count(line.qty)}</td>
                        <td className="px-3 py-2.5">
                          <span className="mr-2">{dayLabel(line.expiresOn)}</span>
                          {line.state === "expired" && <Pill tone="bad">Expired</Pill>}
                          {line.state === "soon" && (
                            <Pill tone="warn">In {daysBetween(today, line.expiresOn)} days</Pill>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[12.5px] text-slate-600">
                          {line.receivedOn ? dayLabel(line.receivedOn, today) : "—"}
                          {line.receivedBy && <div className="text-[11.5px] text-slate-500">by {line.receivedBy}</div>}
                        </td>
                        {can.cost && (
                          <td className="py-2.5 pl-3 text-right tabular-nums">
                            {line.unitCost === null ? <span className="text-slate-500">Not known</span> : peso(line.unitCost)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {data.coming.length > 0 && (
              <div className="mt-3 flex flex-col gap-1 border-t border-slate-100 pt-3">
                <div className="text-xs font-semibold text-slate-500">Coming</div>
                {data.coming.map((row) => (
                  <div key={row.to} className="flex flex-wrap justify-between gap-x-4">
                    <span>
                      {count(row.qty)} into {row.warehouse} · {row.supplier} ·{" "}
                      {can.cost ? (
                        <Link
                          to={row.to}
                          className="font-medium text-brand"
                        >
                          {row.code}
                        </Link>
                      ) : (
                        row.code
                      )}
                    </span>
                    <span className={row.late ? "font-semibold text-bad" : "text-slate-500"}>
                      {row.late ? "Late · was due " : "Due "}
                      {dayLabel(row.expectedOn, today)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="mb-3 border-b border-slate-100 pb-2.5 text-sm font-semibold tracking-tight text-slate-900">
              What moved
            </h2>
            {data.moves.length === 0 ? (
              <EmptyState title="No movement yet.">Stock received, moved, counted, packed for an order or back from one shows here.</EmptyState>
            ) : (
              <ul className="flex flex-col">
                {data.moves.map((move) => (
                  <li
                    key={move.id}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-slate-100 py-2 last:border-b-0"
                  >
                    <span className="w-28 shrink-0 text-slate-500">{timeLabel(move.at)}</span>
                    <span className="font-medium">{MOVE[move.kind] ?? move.kind}</span>
                    <span
                      className={
                        move.qty < 0 ? "font-semibold text-bad" : "font-semibold text-good"
                      }
                    >
                      {move.qty > 0 ? "+" : "−"}
                      {count(Math.abs(move.qty))}
                    </span>
                    <span className="text-slate-500">
                      {move.batchNo} · {move.warehouse}
                      {move.ref ? ` · ${move.ref}` : ""}
                      {move.note ? ` · ${move.note}` : ""}
                    </span>
                    <span className="ml-auto text-xs text-slate-500">{move.by}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-4">
          {/* Prices and promos first: what a seller looks for, seen without scrolling. */}
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
              <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                Prices & promos{" "}
                <span className="text-xs font-normal text-slate-500">for one {piece}</span>
              </h2>
              {can.price && (
                <Button small onClick={() => setOpen({ kind: "prices" })}>
                  <Pencil size={14} aria-hidden="true" /> Edit prices
                </Button>
              )}
            </div>
            <dl className="flex flex-col">
              {data.buyerTypes.map(({ key, label }) => (
                <div
                  key={key}
                  className="flex justify-between gap-4 border-b border-slate-100 py-2"
                >
                  <dt className="text-slate-500">{label}</dt>
                  <dd
                    className={
                      data.prices[key] === undefined ? "text-slate-500" : "text-right font-medium"
                    }
                  >
                    {data.prices[key] === undefined ? "Not set" : peso(data.prices[key] as number)}
                    {size > 1 && data.prices[key] !== undefined && (
                      <div className="text-xs font-normal text-slate-500">
                        {peso(packPrice(data.prices[key] as number, data.packPrices[key], size))}{" "}
                        for {medicine.pack ?? `a pack of ${size}`}
                      </div>
                    )}
                    {data.cost && data.prices[key] !== undefined && (
                      <Margin
                        price={data.prices[key] as number}
                        cost={data.cost.average}
                        vat={medicine.vat}
                      />
                    )}
                  </dd>
                </div>
              ))}
              {promoNow && (
                <div className="flex justify-between gap-4 py-2">
                  <dt className="font-semibold text-brand-dark">
                    {promoNow.name} · to {dayLabel(promoNow.endsOn, today)}
                  </dt>
                  <dd className="text-right font-semibold">
                    {peso(promoNow.amount)}
                    {data.cost && (
                      <Margin price={promoNow.amount} cost={data.cost.average} vat={medicine.vat} />
                    )}
                  </dd>
                </div>
              )}
            </dl>
            {data.cost && (
              <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px]">
                <div className="font-semibold">
                  What one {piece} cost us (price + freight, customs…):{" "}
                  {data.cost.min === data.cost.max
                    ? peso(data.cost.min)
                    : `${peso(data.cost.min)} to ${peso(data.cost.max)}`}
                </div>
                <div className="text-slate-500">
                  Average on the shelf {peso(data.cost.average)}. The margin beside each price is
                  against this average
                  {medicine.vat === "vat12" ? ", with the 12% VAT taken out of the price" : ""}. Press a batch
                  on the left for its full cost: the vendor's price and each extra cost, a {piece} and on
                  the whole batch.
                </div>
              </div>
            )}
            {/* Promos and offers in one list (29 Nov, the walk: "Promos: No promo" stood over three
                running Christmas offers): a promo is a price for everyone, an offer is Buy X Take Y
                or a price for one kind of buyer; orders take both by themselves. "None" only when
                neither runs. */}
            <div className="mt-2 flex flex-col gap-1.5 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div className="text-xs font-semibold text-slate-500">
                  Promos & offers
                  {runningDeals > 0 && <span className="font-normal"> · {count(runningDeals)} running</span>}
                </div>
                {can.price && (
                  <button type="button" onClick={() => setOpen({ kind: "promo" })} className="text-[13px] font-medium text-brand">
                    + Add a promo or offer
                  </button>
                )}
              </div>
              {data.promos.length === 0 && data.offers.length === 0 && (
                <EmptyState small title="No promo or offer.">
                  A promo price or an offer on this medicine shows here.
                </EmptyState>
              )}
              {data.promos.map((promo) => (
                <div
                  key={`promo-${promo.id}`}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
                >
                  <span>
                    <span className="text-xs font-semibold text-slate-500">Promo · </span>
                    {promo.name} · {peso(promo.amount)}
                    <span className="text-slate-500">
                      {" "}
                      · {dayLabel(promo.startsOn, today)} to {dayLabel(promo.endsOn, today)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Pill tone={promo.state === "now" ? "brand" : "plain"}>
                      {promo.state === "now"
                        ? "Running"
                        : promo.state === "later"
                          ? "Not started"
                          : "Ended"}
                    </Pill>
                    {can.price && promo.state !== "ended" && (
                      <button
                        type="button"
                        onClick={() => endPromo(promo.id)}
                        className="text-[13px] font-medium text-bad"
                      >
                        End
                      </button>
                    )}
                  </span>
                </div>
              ))}
              {data.offers.map((offer) => (
                <div key={`offer-${offer.id}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span>
                    <span className="text-xs font-semibold text-slate-500">Offer · </span>
                    {offer.name}
                    {offer.price !== null ? ` · ${peso(offer.price)} a piece` : ""}
                    <span className="text-slate-500">
                      {" "}
                      · {offer.buyerLabel} · from {dayLabel(offer.startsOn, today)}
                      {offer.endsOn ? ` to ${dayLabel(offer.endsOn, today)}` : ", until ended"}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Pill tone={offer.state === "now" ? "brand" : "plain"}>
                      {offer.state === "now" ? "Running" : offer.state === "later" ? "Not started" : "Ended"}
                    </Pill>
                    {can.price && offer.state !== "ended" && (
                      <button
                        type="button"
                        onClick={() => endOffer(offer.id)}
                        className="text-[13px] font-medium text-bad"
                      >
                        End
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>
            <PcsoPrices data={data} editable={can.price} piece={piece} />
          </Card>

          <Card className="p-4">
            <h2 className="mb-3 border-b border-slate-100 pb-2.5 text-sm font-semibold tracking-tight text-slate-900">
              Details
            </h2>
            <dl className="flex flex-col">
              {(
                [
                  ["Molecule", medicine.generic],
                  ["Strength", medicine.strength],
                  ["Form", medicine.form],
                  ["Pack", medicine.pack],
                  ["One piece is a", medicine.unit],
                  ["Pieces in a pack", size > 1 ? count(size) : null],
                  ["Category", medicine.category],
                  ["Maker", medicine.manufacturer],
                  ["Our brand", medicine.brand],
                  ["SKU", medicine.sku],
                  ["System code", medicine.code],
                  ["Added to the list", medicine.addedOn ? `${dayLabel(medicine.addedOn)}${medicine.addedBy ? ` by ${medicine.addedBy}` : ""}` : null],
                ] as const
              )
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div
                    key={label}
                    className="flex justify-between gap-4 border-b border-slate-100 py-2 last:border-b-0"
                  >
                    <dt className="text-slate-500">{label}</dt>
                    <dd className="text-right font-medium">{value}</dd>
                  </div>
                ))}
            </dl>
          </Card>

          {can.price && data.priceChanges.length > 0 && (
            <Card className="p-4">
              <h2 className="mb-3 border-b border-slate-100 pb-2.5 text-sm font-semibold tracking-tight text-slate-900">
                Price history
              </h2>
              <ul className="flex flex-col">
                {data.priceChanges.map((change) => (
                  <li key={change.id} className="border-b border-slate-100 py-2 last:border-b-0">
                    <div>
                      {change.what}: {change.old === null ? "none" : peso(change.old)} →{" "}
                      {change.new === null ? "none" : peso(change.new)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {change.by} · {timeLabel(change.at)}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      {open?.kind === "receive" && (
        <ReceiveDialog
          warehouses={warehouses}
          medicines={choice}
          medicineId={medicine.id}
          canCost={can.cost}
          onClose={close}
        />
      )}
      {open?.kind === "move" && <MoveDialog detail={data} onClose={close} />}
      {open?.kind === "count" && <CountDialog detail={data} start={open.line} onClose={close} />}
      {open?.kind === "edit" && <MedicineDialog medicine={medicine} onClose={close} />}
      {open?.kind === "prices" && <PricesDialog detail={data} onClose={close} />}
      {open?.kind === "promo" && <PromoDialog detail={data} onClose={close} tabs={<DealKinds now="promo" onPick={(kind) => setOpen({ kind })} />} />}
      {open?.kind === "offer" && <OfferDialog detail={data} onClose={close} tabs={<DealKinds now="offer" onPick={(kind) => setOpen({ kind })} />} />}
      {open?.kind === "batch" && <BatchPopup batchId={open.batchId} onClose={close} />}
      {open?.kind === "news" && (
        <NewsDialog medicines={choice} medicineId={medicine.id} onClose={close} />
      )}
    </div>
  );
}

/** What is left of a price after the landed cost, in pesos and as a share of the price. */
/** What is left of a price after the cost; a VAT-inclusive price counts without its VAT (the VAT
 *  is the government's, not margin). */
function Margin({ price, cost, vat }: { price: number; cost: number; vat?: string }) {
  const net = vat === "vat12" ? Math.round(price / 1.12) : price;
  const margin = net - cost;
  const share = net > 0 ? Math.round((margin / net) * 100) : 0;
  return (
    <div className={`text-xs font-normal ${margin < 0 ? "text-bad" : "text-good"}`}>
      {margin < 0 ? "−" : "+"}
      {peso(Math.abs(margin))} · {share}%
    </div>
  );
}

/** Our stock at pharmacies (consignment): all of them, or the one picked from the list. */
function AtPharmacies({ list, total }: { list: NonNullable<MedicineDetail["atPharmacies"]>; total: number }) {
  const [at, setAt] = useState<string>("all");
  const one = list.find((row) => String(row.warehouseId) === at);
  // The page of the stock at pharmacies is the desks' (the API's CONSIGNMENT_VIEW); a seller reads
  // the figure here and no link they can't open (19 Dec walk: a MedRep got an empty page).
  const me = useMe().data;
  const opens = !!me && ["inventory", "admin", "ceo", "management", "finance", "dispatch"].includes(me.role);
  return (
    <div className="col-span-2 flex flex-col gap-1 rounded-xl border border-violet-200 bg-violet-50/50 p-3">
      <span className="text-[12px] text-slate-600">At pharmacies (consignment) · not physically available</span>
      <span className="text-xl font-bold tabular-nums text-slate-900">{count(one ? one.qty : total)}</span>
      <PickOne
        label="Pharmacy"
        placeholder="All pharmacies"
        rows={[{ key: "all", label: `All ${list.length} ${list.length === 1 ? "pharmacy" : "pharmacies"}` }, ...list.map((row) => ({ key: String(row.warehouseId), label: row.name, sub: `${count(row.qty)} pieces` }))]}
        value={at}
        onPick={(row) => row && setAt(row.key)}
      />
      {opens && (
        <Link to={`/inventory/pharmacies${one ? `?at=${one.warehouseId}` : ""}`} className="text-[12px] font-semibold text-brand hover:underline">
          Open {one ? one.name : "Stock at pharmacies"} →
        </Link>
      )}
    </div>
  );
}

/** The registration's stage, as the Registrations page names it, when it has no date yet. */
const REGISTRATION_STATUS: Record<string, string> = {
  preparing: "Being prepared",
  filed: "Filed with the FDA",
  approved: "Approved",
  renewal_filed: "Renewal filed",
  expired: "Expired",
};

function Figure({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: "bad";
}) {
  return (
    <div
      className={`flex flex-col gap-0.5 rounded-xl border p-3 ${
        tone === "bad"
          ? "border-rose-200 bg-rose-50 text-rose-700"
          : strong
            ? "border-emerald-200 bg-emerald-50/70"
            : "border-slate-200 bg-white"
      }`}
    >
      <span className="text-[11px] font-semibold text-slate-500">{label}</span>
      <span
        className={`text-lg font-bold tracking-tight tabular-nums ${tone === "bad" ? "" : strong ? "text-emerald-800" : "text-slate-900"}`}
      >
        {value}
      </span>
    </div>
  );
}

/**
 * PCSO asks for three quotations: ours and two other vendors' (Aryan, 26 Nov, as the old CRM).
 * The two vendors' price for one piece, typed once here, fills a PCSO case's quotations 2 and 3
 * by themselves; a vendor that is one of the group's companies gets its own letterhead.
 */
function PcsoPrices({ data, editable, piece }: { data: MedicineDetail; editable: boolean; piece: string }) {
  const queries = useQueryClient();
  const action = useAction();
  const [editing, setEditing] = useState(false);
  const start = () =>
    ([2, 3] as const).map((slot) => {
      const found = data.canvass.find((one) => one.slot === slot);
      return { slot, vendor: found?.vendor ?? "", amount: found ? (found.amount / 100).toFixed(2) : "" };
    });
  const [rows, setRows] = useState(start);
  if (!editable && data.canvass.length === 0) return null;
  async function save() {
    const ok = await action.run(async () => {
      const body: Record<number, { vendor: string; amount: number } | null> = {};
      for (const row of rows)
        body[row.slot] =
          row.vendor.trim() || row.amount.trim()
            ? { vendor: row.vendor.trim(), amount: Math.round(Number(row.amount.replace(/,/g, "")) * 100) || 0 }
            : null;
      await api(`/api/inventory/medicines/${data.medicine.id}/canvass`, { body });
    });
    if (!ok) return;
    setEditing(false);
    await queries.invalidateQueries({ queryKey: ["inventory"] });
  }
  return (
    <div className="mt-2 flex flex-col gap-1.5 border-t border-slate-100 pt-3">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs font-semibold text-slate-500">PCSO's quotations 2 and 3</div>
        {editable && !editing && (
          <button
            type="button"
            onClick={() => {
              setRows(start());
              setEditing(true);
            }}
            className="text-[13px] font-medium text-brand"
          >
            {data.canvass.length ? "Change" : "Add"}
          </button>
        )}
      </div>
      {!editing &&
        (data.canvass.length === 0 ? (
          <div className="text-slate-500">Not set: a PCSO case's other two quotations are typed by hand.</div>
        ) : (
          data.canvass.map((one) => (
            <div key={one.slot} className="flex justify-between gap-3">
              <span>
                Quotation {one.slot}: {one.vendor}
              </span>
              <span className="tabular-nums">
                {peso(one.amount)} a {piece}
              </span>
            </div>
          ))
        ))}
      {editing && (
        <div className="flex flex-col gap-2">
          {rows.map((row, at) => (
            <div key={row.slot} className="grid gap-2 sm:grid-cols-[1fr_8rem]">
              <input
                aria-label={`Quotation ${row.slot}: vendor`}
                placeholder={`Quotation ${row.slot}: vendor's name`}
                className="field"
                value={row.vendor}
                onChange={(event) => setRows((all) => all.map((one, i) => (i === at ? { ...one, vendor: event.target.value } : one)))}
              />
              <input
                aria-label={`Quotation ${row.slot}: price of one ${piece} (₱)`}
                placeholder={`₱ a ${piece}`}
                inputMode="decimal"
                className="field tabular-nums"
                value={row.amount}
                onChange={(event) => setRows((all) => all.map((one, i) => (i === at ? { ...one, amount: event.target.value } : one)))}
              />
            </div>
          ))}
          <div className="text-[11px] text-slate-500">
            The same vendor on every medicine, above our price. Empty both to take one off.
          </div>
          <Problem message={action.problem?.message} />
          <div className="flex justify-end gap-2">
            <Button small onClick={() => setEditing(false)} disabled={action.busy}>
              Cancel
            </Button>
            <Button small variant="primary" onClick={save} disabled={action.busy}>
              {action.busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

