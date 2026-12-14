// Create order, a part of the form. It reads the whole form from f (state.tsx).
import { medicineLabel } from "../../inventory/names";
import { MedicineRequestDialog } from "../../inventory/requests";
import { VAT_WORDS } from "../../inventory/vat";
import { count, dayLabel, inPacks, peso } from "../../ui";
import { packStep } from "../form-helps";
import { MedicineFinder, packWord } from "../medicine-finder";
import { BOX, FIELD, FIELD_LABEL, HELP, LINE_GRID, NEWS_WORDS, Part, REFILL_DAYS, USUAL, manilaToday, plusDays } from "./kit";
import type { OrderForm } from "./state";
import { lineAmount, priceText } from "@2mg/api/price";
import type { BuyerType } from "@2mg/api/types";
import { Gift } from "lucide-react";

/** Create order, the medicines, their prices and the next refill. */
export function MedicinesSection({ f }: { f: OrderForm }) {
  const { action, addBundle, addMedicine, askingMedicine, bundleSets, bundlesHere, byId, catalogue, change, division, divisionKinds, eachOf, findMedicine, lineError, lines, listOf, medicines, missing, offerFree, offerTakes, orderType, patientPrices, picked, pickedDivision, pricesOf, refillAsked, refillNote, refillOn, relief, reliefBase, setAskingMedicine, setFindMedicine, setLines, setRefillNote, setRefillOn, shown, stock, stockOf, withRelief } = f;
  if (!catalogue.data || !stock.data) return null;
  return (
    <>
      {(
      <>
      {/* 3 · Medicines: price from Inventory by the buyer's kind, VAT shown (the hub's third part) */}
      <Part
        number={3}
        title="Medicines"
      >
          <datalist id="promo-kinds">
            {["Buy 1 Take 1", "Buy 2 Take 1", "Buy 10 Take 1", "Sample", "Promo"].map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>

        {askingMedicine && catalogue.data && (
          <MedicineRequestDialog
            catalogue={catalogue.data}
            start={{ id: 0, name: findMedicine.trim(), strength: null }}
            onClose={() => {
              setAskingMedicine(false);
              setFindMedicine("");
            }}
          />
        )}
        {action.at("items") && <div className="text-xs text-rose-700">{action.at("items")}</div>}
        <div>
        <div aria-hidden="true" className={`hidden gap-x-3 border-b border-slate-200 pb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase sm:grid ${LINE_GRID}`}>
          <span>Medicine</span>
          <span>Price</span>
          <span className="text-center">Qty</span>
          <span className="text-right">Total</span>
          <span />
        </div>
        <ul className="divide-y divide-slate-200 border-b border-slate-200">
        {lines.length === 0 && (
          <li className="py-4 text-[13px] text-slate-500">No medicines yet. Find one below to add it.</li>
        )}
        {lines.map((line, index) => {
          const row = byId.get(line.medicineId);
          if (!row) return null;
          // A medicine with a Buy X Take Y running: its free pieces come by themselves (below).
          if (line.free && offerTakes(line.medicineId)) return null;
          if (line.free)
            return (
              <li key={line.key} className="flex flex-col gap-2 bg-emerald-50/70 px-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="mr-2 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Free
                    </span>
                    <span className="text-sm font-semibold text-slate-900">
                      {medicineLabel(row.name, row.strength)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-sm font-semibold text-emerald-800 tabular-nums">₱0</span>
                    <button
                      type="button"
                      aria-label={`Remove the free ${row.name}`}
                      onClick={() =>
                        setLines((all) => all.filter((other) => other.key !== line.key))
                      }
                      className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700"
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className={FIELD_LABEL}>Promo</span>
                    <input
                      list="promo-kinds"
                      value={line.reason}
                      onChange={(event) => change(line.key, { reason: event.target.value })}
                      className={FIELD}
                      placeholder="e.g. Buy 1 Take 1"
                    />
                  </label>
                  <label className="flex w-28 flex-col gap-1">
                    <span className={FIELD_LABEL}>Free pieces</span>
                    <input
                      inputMode="numeric"
                      value={line.qty}
                      onChange={(event) =>
                        change(line.key, {
                          qty: Math.max(0, Number(event.target.value.replace(/\D/g, "")) || 0),
                        })
                      }
                      className={`${FIELD} text-center font-semibold tabular-nums`}
                    />
                  </label>
                </div>
                {lineError(index, "qty") && (
                  <div className="text-xs text-rose-700">{lineError(index, "qty")}</div>
                )}
              </li>
            );
          const held = stockOf(row.id);
          const short = line.qty > row.free;
          const list = listOf(line);
          const each = eachOf(line);
          const below = line.lower && each < list;
          const option = pricesOf(row).find((item) => item.kind === line.priceKind);
          // A patient's order (not SC/PWD's: the law sets that price) offers "Other price" (decision 11).
          const otherTile = patientPrices && !withRelief;
          return (
            <li key={line.key} className="flex flex-col gap-2 py-3">
              {/* One line per medicine (12 Dec, the developer): name with an "i" for the details on
                  hover, the price, how many, the amount, + Free and remove. */}
              <div className={`grid items-center gap-x-3 gap-y-2 ${LINE_GRID}`}>
                <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm font-semibold tracking-tight text-slate-900">
                    {medicineLabel(row.name, row.strength)}
                  </span>
                  <span className="group relative shrink-0">
                    <button
                      type="button"
                      aria-label={`About ${row.name}`}
                      className="grid size-5 place-items-center rounded-full border border-slate-300 text-[11px] font-semibold italic leading-none text-slate-500 hover:border-slate-500 hover:text-slate-800"
                    >
                      i
                    </button>
                    <span
                      role="tooltip"
                      className="pointer-events-none invisible absolute top-6 left-0 z-30 w-72 rounded-lg border border-slate-200 bg-white p-3 text-[12px] leading-snug text-slate-700 opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
                    >
                      {row.pack && <span className="block">Pack: {row.pack.toLowerCase()}</span>}
                      {/* VAT as Inventory keeps it, so nobody looks it up by hand (Aryan, 17 Nov). */}
                      <span className="block">{VAT_WORDS[row.vat] ?? row.vat}</span>
                      <span className="block">{row.rx ? "Needs a prescription" : "Over the counter"}</span>
                      <span className="block">
                        {peso(each)} each{inPacks(line.qty, row.packSize) ? ` · ${inPacks(line.qty, row.packSize)}` : ""}
                      </span>
                      {withRelief && (
                        <span className="block">
                          {relief?.kind === "pwd" ? "PWD" : "Senior citizen"} price {peso(each)} (patient price {peso(reliefBase(line))}, no VAT, 20% off)
                        </span>
                      )}
                      {held?.coming && short && <span className="block">More arrive {dayLabel(held.coming.on)}</span>}
                      {/* What Dispatch announced about this medicine (the hub showed it on the items). */}
                      {(stock.data?.news ?? [])
                        .filter((one) => one.medicineId === row.id)
                        .map((one) => (
                          <span key={one.id} className="block">
                            {NEWS_WORDS[one.kind]}
                            {one.message ? `: ${one.message}` : ""} · {one.by}
                          </span>
                        ))}
                    </span>
                  </span>
                  {/* Sellers don't need the shelf's numbers (Aryan, 18 Nov): only when it runs out. */}
                  {short && (
                    <span className="shrink-0 text-[11px] font-semibold text-rose-700">
                      {row.free <= 0 ? "Out of stock" : "Not all in stock"}
                    </span>
                  )}
                </div>
                {row.generic && <div className="truncate text-[11px] text-slate-500">{row.generic}</div>}
                </div>
                {line.priceKind === "bundle" ? (
                  <span className="truncate text-[13px] text-slate-700" title="Its share of the bundle's price, set by Finance">
                    {catalogue.data?.bundles.find((one) => one.id === line.bundleId)?.name ?? "Bundle"} · {peso(eachOf(line))}
                  </span>
                ) : pricesOf(row).length === 0 ? (
                  <span className="text-xs text-rose-700">No price set yet. Ask Management.</span>
                ) : (
                  <select
                    aria-label={`Price of ${row.name}`}
                    value={!withRelief && line.lower ? "__other" : line.priceKind}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === "__other")
                        change(line.key, {
                          lower: true,
                          given: otherTile ? line.given || priceText(listOf(line)) : String(list / 100),
                          // A PO's price is mapped against ours (Aryan, 19 Nov); Management decides.
                          ...(orderType === "po" && !otherTile ? { reason: "As on their PO" } : {}),
                        });
                      else change(line.key, { priceKind: value, lower: false, given: "", reason: "", pricePicked: true });
                    }}
                    className="h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-[13px] tabular-nums"
                  >
                    {pricesOf(row).map((item) => (
                      <option key={item.kind} value={item.kind}>
                        {item.label} · {peso(item.amount)}
                      </option>
                    ))}
                    {!withRelief && (
                      <option value="__other">{orderType === "po" && !otherTile ? "Their PO's price…" : "Other price…"}</option>
                    )}
                  </select>
                )}
                {/* + and − move by the pack (29 Nov, the walk's flow ideas: a box of 30 went to 31);
                    below one pack, by a piece. Any number can still be typed. */}
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white">
                  <button
                    type="button"
                    aria-label={`One ${row.packSize > 1 ? packWord(row).split(" ")[0] || "pack" : (row.unit ?? "piece")} less of ${row.name}`}
                    onClick={() => (line.bundleId ? bundleSets(line, false) : change(line.key, { qty: packStep(line.qty, row.packSize, false) }))}
                    className="grid size-10 place-items-center text-slate-600 hover:bg-slate-50"
                  >
                    <span aria-hidden="true" className="text-lg leading-none">−</span>
                  </button>
                  <input
                    aria-label={`How many ${row.unit ?? "pieces"} of ${row.name}`}
                    inputMode="numeric"
                    value={line.qty}
                    // A bundle's pieces go by whole sets (− and +).
                    readOnly={Boolean(line.bundleId)}
                    onChange={(event) =>
                      change(line.key, {
                        qty: Math.max(0, Number(event.target.value.replace(/\D/g, "")) || 0),
                      })
                    }
                    className="w-14 border-0 bg-transparent text-center text-sm font-semibold text-slate-900 tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={`One ${row.packSize > 1 ? packWord(row).split(" ")[0] || "pack" : (row.unit ?? "piece")} more of ${row.name}`}
                    onClick={() => (line.bundleId ? bundleSets(line, true) : change(line.key, { qty: packStep(line.qty, row.packSize, true) }))}
                    className="grid size-10 place-items-center text-slate-600 hover:bg-slate-50"
                  >
                    <span aria-hidden="true" className="text-lg leading-none">+</span>
                  </button>
                </div>
                <span className="text-right text-sm font-semibold text-slate-900 tabular-nums">
                  {peso(lineAmount(line.qty, each))}
                </span>
                <div className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  aria-label={line.bundleId ? `Remove the bundle with ${row.name}` : `Remove ${row.name}`}
                  onClick={() =>
                    setLines((all) =>
                      all.filter((other) => (line.bundleId ? other.bundleId !== line.bundleId : other.key !== line.key)),
                    )
                  }
                  className="grid size-8 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <span aria-hidden="true">×</span>
                </button>
                </div>
              </div>
              {lineError(index, "priceKind") && (
                <div className="text-xs text-rose-700">{lineError(index, "priceKind")}</div>
              )}
              {lineError(index, "qty") && (
                <div className="text-xs text-rose-700">{lineError(index, "qty")}</div>
              )}

              {!withRelief && line.lower && (
                <div data-need={line.reason.trim() ? undefined : "Why the price is different"} className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-900">
                      {otherTile
                        ? `Other price · the patient's price is ${peso(list)}`
                        : (
                          <>
                            {orderType === "po" ? "Their PO's price against " : "Giving another price than "}
                            {option ? `the ${option.label.toLowerCase()} price` : "these"}
                          </>
                        )}
                    </span>
                    <button
                      type="button"
                      onClick={() => change(line.key, { lower: false, given: "", reason: "" })}
                      className="text-[11px] font-medium text-amber-800 hover:underline"
                    >
                      {otherTile ? "Use the patient's price" : "Use the price"}
                    </button>
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-amber-900">
                      {orderType === "po" ? "Their PO price (₱ each)" : otherTile ? "The patient pays (₱ each)" : "You gave it at (₱ each)"}
                    </span>
                    <input
                      inputMode="decimal"
                      value={line.given}
                      onChange={(event) => {
                        // Up to 6 decimals, as the old hub's price box.
                        if (/^[\d,]*\.?\d{0,6}$/.test(event.target.value.replace(/[₱\s]/g, ""))) change(line.key, { given: event.target.value });
                      }}
                      className={FIELD}
                    />
                  </label>
                  {lineError(index, "unitPrice") && (
                    <div className="text-xs text-rose-700">{lineError(index, "unitPrice")}</div>
                  )}
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-amber-900">{otherTile ? "Why (needed)" : "Why"}</span>
                    <input
                      value={line.reason}
                      onChange={(event) => change(line.key, { reason: event.target.value })}
                      className={FIELD}
                      placeholder={otherTile ? "e.g. the price the doctor promised the patient" : "e.g. Hospital asked to match their last order"}
                    />
                  </label>
                  {lineError(index, "reason") && (
                    <div className="text-xs text-rose-700">{lineError(index, "reason")}</div>
                  )}
                  {below && (
                    <div className="text-xs text-amber-900">
                      {peso(list - each)} below the {option?.label.toLowerCase()} price (
                      {((100 * (list - each)) / list).toFixed(1)}%). Management decides.
                    </div>
                  )}
                  {line.lower && each > list && (
                    <div className="text-xs text-amber-900">
                      {peso(each - list)} above the {option?.label.toLowerCase()} price. Management
                      sees it.
                    </div>
                  )}
                </div>
              )}
              {offerTakes(line.medicineId) && (
                // The hub's "🎁 Buy 1 Take 1 · +N free": added by the system, as the offer gives it.
                <div className="flex items-center gap-2 rounded-lg bg-good-tint px-3 py-2 text-xs font-semibold text-good">
                  <Gift className="size-4 shrink-0" aria-hidden="true" />
                  {offerTakes(line.medicineId)?.name} · +{count(offerFree(line))} free, added by itself
                  {offerFree(line) === 0
                    ? ` (from ${count(offerTakes(line.medicineId)?.buy ?? 1)} bought)`
                    : ""}
                </div>
              )}
            </li>
          );
        })}
        </ul>
        {/* The lines as an invoice, as ovio's quotation sets them out, and the search under them, so
            each medicine found is added at the foot of the list (12 Dec, the developer). */}
        <div data-need="At least one medicine">
        <MedicineFinder
          id="order-medicine"
          buyer={(patientPrices ? "patient" : picked ? USUAL[picked.kind] : (divisionKinds?.[0] ?? "patient")) as BuyerType}
          division={divisionKinds ? { name: pickedDivision, kinds: divisionKinds } : null}
          catalogue={{ ...catalogue.data, rows: medicines }}
          taken={lines.map((line) => line.medicineId)}
          takenWhy="Already on the order"
          onPick={addMedicine}
          missing={(text) => (
            // Not in our list: ask Inventory for it, so it can be bought in (the order waits).
            <span className="flex items-center justify-between gap-3">
              <span>"{text}" isn't in our list.</span>
              <button
                type="button"
                onClick={() => {
                  setFindMedicine(text);
                  setAskingMedicine(true);
                }}
                className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                Ask Inventory for it
              </button>
            </span>
          )}
        />
        </div>
        {/* Finance's bundles for this Division (12 Dec, as ovio has them): one press adds the set. */}
        {bundlesHere.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-semibold text-slate-600">Bundles for {pickedDivision || "this order"}:</span>
            {bundlesHere.map((bundle) => (
              <button
                key={bundle.id}
                type="button"
                onClick={() => addBundle(bundle)}
                title={bundle.items.map((item) => `${item.qty} × ${byId.get(item.medicineId)?.name ?? "a medicine"}`).join(", ")}
                className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-800 hover:border-slate-500"
              >
                + {bundle.name} · {peso(bundle.price)}
              </button>
            ))}
          </div>
        )}
        </div>
        {/* "Next refill" (Aryan, 29 Nov: "in the Online desk the refill was asked right when making
            the order; keep it manual in the MedRep's order too"): the case's own question, in its
            words, empty until the seller types it. Optional. */}
        {refillAsked && shown("nextRefill") && (
          <div className={`${BOX} flex flex-col gap-3`}>
            <div>
              <div className="text-[13px] font-semibold text-slate-900">
                Next refill <span className="font-normal text-slate-500">(optional)</span>
              </div>
              <div className="mt-0.5 text-[12px] text-slate-600">When do their medicines run out? Ask them, or count the tablets.</div>
            </div>
            {/* The quick gaps as one control, the day beside it at the same height. */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-slate-700">In</span>
                <div role="group" aria-label="Next refill in" className="grid h-11 grid-cols-4 overflow-hidden rounded-lg border border-slate-300">
                  {REFILL_DAYS.map((days) => {
                    const day = plusDays(manilaToday(), days);
                    const on = refillOn === day;
                    return (
                      <button
                        key={days}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setRefillOn(day)}
                        className={`border-l border-slate-300 text-[13px] font-semibold first:border-l-0 ${on ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
                      >
                        {days} days
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className="flex flex-col gap-1">
                <span className="flex items-center justify-between text-[13px] font-medium text-slate-700">
                  Or on a day
                  {refillOn && (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.preventDefault();
                        setRefillOn("");
                        setRefillNote("");
                      }}
                      className="text-[12px] font-medium text-slate-500 hover:text-slate-900 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </span>
                <input
                  type="date"
                  aria-label="Next refill day"
                  className={FIELD}
                  min={manilaToday()}
                  value={refillOn}
                  onChange={(event) => setRefillOn(event.target.value)}
                />
              </label>
            </div>
            {action.at("nextRefill.on") && <div className="text-xs text-rose-700">{action.at("nextRefill.on")}</div>}
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-slate-700">Note</span>
              <input
                className={FIELD}
                aria-label="Next refill note"
                placeholder="e.g. 30 tablets, 1 a day"
                maxLength={200}
                value={refillNote}
                onChange={(event) => setRefillNote(event.target.value)}
              />
            </label>
            <div className={HELP}>
              {refillOn
                ? `Their next refill: ${dayLabel(refillOn)}. It is kept on ${picked?.name ?? "the customer"} once the order is placed, and shows on your refills.`
                : "Set it and it shows on your refills, their page and My doctors."}
            </div>
          </div>
        )}
      </Part>
      </>
      )}
    </>
  );
}
