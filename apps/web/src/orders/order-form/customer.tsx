// Create order, a part of the form. It reads the whole form from f (state.tsx).
import { shortPeso } from "../../ceo";
import { initials } from "../../look";
import { Notice } from "../../notice";
import { PageState, dayLabel, peso } from "../../ui";
import { CustomerCombo } from "./customer-pick";
import { BOX, ChoiceTile, FIELD, FIELD_LABEL, HELP, Label, SELECT, TYPE_LOOK, monthYear, typesFor } from "./kit";
import type { OrderForm } from "./state";
import { ORDER_TYPE_HINT, ORDER_TYPE_LABEL } from "@2mg/api/divisions";
import { priceText } from "@2mg/api/price";
import { Banknote, Wallet } from "lucide-react";

/** Create order, the customer and their order type. */
export function CustomerSection({ f }: { f: OrderForm }) {
  const { action, asked, byId, change, customer, customerId, customerPo, customers, everyKind, findCustomer, fixId, glSenior, kindLabel, kindRows, lines, management, me, orderType, otherKinds, papers, patientName, picked, pickedDivision, pricesOf, relief, reliefOnFile, seniorOrder, setAdding, setCustomerId, setCustomerPo, setEveryKind, setFindCustomer, setGlSenior, setLines, setOrderType, setRelief, setTenderId, standing, tenderId, terms, total } = f;
  return (
    <>
        {picked ? (
          <div className={`${BOX} flex flex-col gap-2.5`}>
            <div className="flex items-start gap-3">
              <span
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[13px] font-semibold text-white"
              >
                {initials(picked.name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold tracking-tight text-slate-900">
                  {picked.name}
                </div>
                <div className="text-[11px] text-slate-500">
                  {[
                    // A business's own number tells two of the same name apart (27 Nov).
                    picked.kind !== "patient" ? picked.code : null,
                    kindLabel,
                    picked.city,
                    picked.lastOrderOn
                      ? `last order ${dayLabel(picked.lastOrderOn)}`
                      : "no order yet",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              {!fixId && (
                <button
                  type="button"
                  onClick={() => setCustomerId(null)}
                  className="h-9 px-1 text-xs font-medium text-emerald-700 hover:underline"
                >
                  Change
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {me?.role === "medrep" &&
                (picked.inMyArea ? (
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                    In your area
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                    Not in your area
                  </span>
                ))}
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                {terms}
              </span>
              {picked.licenceState === "expired" ? (
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  Licence expired
                </span>
              ) : picked.licenceExpires ? (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  Licence to {monthYear(picked.licenceExpires)}
                </span>
              ) : null}
              {picked.review === "to_review" && (
                <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  Not checked yet
                </span>
              )}
              {/* What the customer's channel keeps on it (19 Nov: "as the MedRep picks, the relevant
                  things come"): the licence missing, a hospital's accreditation and formulary, a
                  chain's listings. */}
              {picked.licenceState === "none" && ["hospital", "drugstore", "distributor"].includes(picked.kind) && (
                <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  No FDA licence on file
                </span>
              )}
              {standing?.accreditation ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    standing.accreditation.status === "accredited"
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                      : standing.accreditation.status === "refused"
                        ? "bg-rose-50 text-rose-700"
                        : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {standing.accreditation.status === "accredited"
                    ? `2MG accredited${standing.accreditation.validUntil ? ` to ${monthYear(standing.accreditation.validUntil)}` : ""}`
                    : standing.accreditation.status === "refused"
                      ? "Accreditation refused"
                      : "Accreditation applied for"}
                </span>
              ) : (
                picked.kind === "hospital" &&
                pickedDivision === "HOSP" && (
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    Accreditation not recorded
                  </span>
                )
              )}
              {standing && standing.formulary.approved + standing.formulary.requested > 0 && (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  {standing.formulary.approved} of ours on its formulary
                  {standing.formulary.requested ? ` · ${standing.formulary.requested} asked for` : ""}
                </span>
              )}
              {standing && standing.listed > 0 && (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  {standing.listed} of ours listed
                </span>
              )}
            </div>
            {standing && standing.awards.length > 0 && (
              <label className="mt-2 flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-700">Which award does this order deliver?</span>
                <select
                  value={tenderId ?? ""}
                  onChange={(event) => setTenderId(event.target.value ? Number(event.target.value) : null)}
                  className={SELECT}
                >
                  <option value="">None: not for a tender</option>
                  {standing.awards.map((award) => (
                    <option key={award.id} value={award.id}>
                      {award.code} · {award.title}
                      {award.deliverBy ? ` · deliver by ${dayLabel(award.deliverBy)}` : ""}
                    </option>
                  ))}
                </select>
                <span className={HELP}>Its tender won, with no order yet: the tender keeps this order as its delivery.</span>
                {/* A tender's order is placed at the bid that won it (Aryan, 23 Nov): its medicines,
                    pieces and prices in one press. Each line says it is the bid's price. */}
                {(() => {
                  const award = standing.awards.find((one) => one.id === tenderId);
                  if (!award || award.lines.length === 0) return null;
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        setLines(
                          award.lines.flatMap((bid, at) => {
                            const row = byId.get(bid.medicineId);
                            const first = row ? pricesOf(row)[0] : undefined;
                            if (!row || !first) return [];
                            return [
                              {
                                key: at + 1,
                                medicineId: bid.medicineId,
                                priceKind: first.kind,
                                qty: bid.qty,
                                lower: bid.unitPrice !== first.amount,
                                given: priceText(bid.unitPrice),
                                reason: `Bid price of ${award.code}`,
                              },
                            ];
                          }),
                        )
                      }
                      className="self-start rounded-[10px] border border-emerald-300 bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      Take the bid's {award.lines.length} {award.lines.length === 1 ? "medicine" : "medicines"} and prices
                    </button>
                  );
                })()}
              </label>
            )}
            {standing && standing.clidpRates.length > 0 && (
              <Notice className="mt-2" icon={Banknote} title="Agreed CLIDP prices">
                {standing.clidpRates.map((rate) => (
                  <span key={rate.medicineId} className="block">
                    {rate.medicine}: {peso(rate.unitPrice)} each{rate.moq ? ` · at least ${rate.moq}` : ""}
                    <span className="text-slate-500"> · since {dayLabel(rate.agreedOn)}</span>
                  </span>
                ))}
              </Notice>
            )}
            {(picked.overdue > 0 ||
              (picked.creditLimit != null && picked.owed + total > picked.creditLimit)) && (
              // Said before placing, so the MedRep can collect or talk to Management first.
              <Notice
                className="mt-2"
                icon={Wallet}
                title={
                  picked.overdue > 0 ? (
                    <>
                      <span className="font-semibold">{shortPeso(picked.overdue)} past due</span>, the oldest {picked.overdueDays}{" "}
                      {picked.overdueDays === 1 ? "day" : "days"} late (owes {shortPeso(picked.owed)} in all).
                    </>
                  ) : (
                    picked.creditLimit != null && (
                      <>
                        With this order they would owe {shortPeso(picked.owed + total)}, over their
                        credit limit of {shortPeso(picked.creditLimit)}.
                      </>
                    )
                  )
                }
              >
                {picked.overdue > 0 && (
                  <>
                    Management sees it before approving: collect first if you can.
                    {picked.creditLimit != null && picked.owed + total > picked.creditLimit && (
                      <span className="block">
                        With this order they would owe {shortPeso(picked.owed + total)}, over their
                        credit limit of {shortPeso(picked.creditLimit)}.
                      </span>
                    )}
                  </>
                )}
              </Notice>
            )}
          </div>
        ) : null}
        {/* "Whose order is it?" is asked first now, in part 1 (28 Nov). */}
        {picked ? null : customerId ? (
          <PageState query={customer} what="the customer" />
        ) : (
          <CustomerCombo
            find={findCustomer}
            onFind={setFindCustomer}
            rows={
              findCustomer.trim()
                ? kindRows.slice(0, 12)
                : // Nothing typed: their customers of this Division's types show straight away
                  // (12 Dec, the developer), the ones ordered for lately first, then by name.
                  [...kindRows]
                    .sort(
                      (a, b) =>
                        (b.lastOrderAt ?? "").localeCompare(a.lastOrderAt ?? "") || a.name.localeCompare(b.name),
                    )
                    .slice(0, 12)
            }
            recentHeading={kindRows.some((row) => row.lastOrderAt) ? "Ordered for lately, then your customers" : "Your customers"}
            kindLabel={(kind) => customers.data?.kinds.find((one) => one.key === kind)?.label}
            loading={customers.isPending}
            otherKinds={!everyKind ? otherKinds : 0}
            onEveryKind={() => setEveryKind(true)}
            canAdd={Boolean(customers.data?.can.add)}
            error={action.at("customerId")}
            onPick={(id) => setCustomerId(id)}
            onAdd={() => setAdding(true)}
          />
        )}
        {/* The order's type follows the customer (12 Dec, the developer): a patient's order is
            Patient or Senior / PWD (a guarantee letter is picked in the Source); a business's is With
            their PO or No PO. Nothing to pick before the customer. */}
        {picked && (
        <div className="flex flex-col gap-1.5">
          <Label text="Order type" needed />
          <div
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))]"
            role="radiogroup"
            aria-label="Order type"
          >
            {typesFor(picked.kind)
              .map((key) => (
                <ChoiceTile
                  key={key}
                  on={orderType === "gl" ? (key === "senior_pwd") === glSenior : orderType === key}
                  disabled={management}
                  icon={TYPE_LOOK[key].icon}
                  tone={TYPE_LOOK[key].tone}
                  title={ORDER_TYPE_LABEL[key]}
                  hint={ORDER_TYPE_HINT[key]}
                  stacked
                  onPick={() => {
                    if (orderType === "gl") {
                      // The letter stays ticked: only Patient or Senior / PWD changes.
                      setGlSenior(key === "senior_pwd");
                      if (key !== "senior_pwd") setRelief(null);
                      return;
                    }
                    setOrderType(key);
                    // Only a Senior / PWD order has their price.
                    if (key !== "senior_pwd") setRelief(null);
                  }}
                />
              ))}
          </div>
          {picked.kind === "patient" && (seniorOrder || relief) ? (
          // A senior citizen's or PWD's ID shown: 20% off and no VAT (the law), or a promo
          // without VAT when lower, never both. Management keeps what the MedRep chose. A Senior /
          // PWD order picks which (19 Nov); no other type has it.
          <div data-need="Senior citizen or PWD|SC / PWD ID number" className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[13px] font-semibold text-slate-900">
                Senior citizen or PWD?
              </span>
              <span className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
                {(
                  [
                    { kind: null, label: "No" },
                    { kind: "senior", label: "Senior citizen" },
                    { kind: "pwd", label: "PWD" },
                  ] as const
                )
                  .filter((choice) => !(seniorOrder && choice.kind === null))
                  .map((choice) => {
                  const on = (relief?.kind ?? null) === choice.kind;
                  return (
                    <button
                      key={choice.label}
                      type="button"
                      disabled={management}
                      aria-pressed={on}
                      onClick={() => {
                        setRelief(
                          choice.kind
                            ? {
                                kind: choice.kind,
                                idNo: relief?.idNo ?? (reliefOnFile?.kind === choice.kind ? reliefOnFile.idNo : ""),
                                name:
                                  relief?.name ??
                                  (reliefOnFile?.kind === choice.kind && reliefOnFile.name
                                    ? reliefOnFile.name
                                    : picked.kind === "patient"
                                      ? picked.name
                                      : patientName),
                              }
                            : null,
                        );
                        // The law's price replaces any other price typed on the lines.
                        if (choice.kind)
                          setLines((all) =>
                            all.map((line) =>
                              line.free ? line : { ...line, lower: false, given: "", reason: "" },
                            ),
                          );
                      }}
                      className={`rounded-md px-3 py-1.5 disabled:cursor-not-allowed ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
                    >
                      {choice.label}
                    </button>
                  );
                })}
              </span>
            </div>
            {relief && (
              <div className="flex flex-wrap gap-3">
                <label className="flex min-w-40 flex-1 flex-col gap-1">
                  <span className={FIELD_LABEL}>
                    {relief.kind === "senior" ? "OSCA ID number" : "PWD ID number"}
                  </span>
                  <input
                    value={relief.idNo}
                    disabled={management}
                    onChange={(event) => setRelief({ ...relief, idNo: event.target.value })}
                    className={FIELD}
                    placeholder="As on their ID"
                  />
                </label>
                <label className="flex min-w-48 flex-1 flex-col gap-1">
                  <span className={FIELD_LABEL}>Name on the ID</span>
                  <input
                    value={relief.name}
                    disabled={management}
                    onChange={(event) => setRelief({ ...relief, name: event.target.value })}
                    className={FIELD}
                  />
                </label>
              </div>
            )}
            {(action.at("relief.idNo") ?? action.at("relief")) && (
              <div className="text-xs text-rose-700">
                {action.at("relief.idNo") ?? action.at("relief")}
              </div>
            )}
            {relief && !management && reliefOnFile && relief.kind === reliefOnFile.kind && relief.idNo === reliefOnFile.idNo && (
              <span className="text-[11px] font-medium text-emerald-700">
                Their ID number is from their order {reliefOnFile.from}: change it if they show another.
              </span>
            )}
            {relief && (
              <span className="text-[11px] text-slate-500">
                {management
                  ? "As the MedRep placed it. "
                  : ""}
                Every paid medicine at its patient price without VAT and 20% off, or its promo
                without VAT when lower (never both).{" "}
                {customer.data?.papers.some((paper) => paper.kind === "senior_id")
                  ? "Their ID's photo is on their file: Management checks it."
                  : "Attach a photo of their ID under Papers: Management checks it."}
              </span>
            )}
          </div>
        ) : null}
          {/* Their PO number: asked on an order with their PO, never on a patient's own (19 Nov). */}
          {orderType === "po" && (
            <label data-need="Their PO number" className="flex max-w-md flex-col gap-1">
              <Label
                text={picked?.kind === "hospital" ? "Hospital PO number" : "Customer's PO number"}
                needed={orderType === "po"}
              />
              <input
                value={customerPo}
                onChange={(event) => setCustomerPo(event.target.value)}
                className={FIELD}
              />
              {orderType === "po" && <span className={HELP}>As on their PO: it goes on the invoice. Attach the PO under Documents.</span>}
            </label>
          )}
          {!orderType && (
            <span className="text-[12px] text-amber-700">Pick the order type: the papers it needs follow.</span>
          )}
        </div>
        )}
    </>
  );
}
