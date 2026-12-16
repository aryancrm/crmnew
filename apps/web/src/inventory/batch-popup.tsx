// One batch, all of it, over the medicine's page (16 Dec, Aryan: click a batch and its full detail
// comes up, what it cost us to bring in, the flight's charge divided over its pieces).

import type { BatchDetail } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api";
import { count, dayLabel, Dialog, PageState, peso } from "../ui";

const WENT: Record<string, string> = {
  deliver: "Packed for orders",
  return: "Back from orders",
  move_out: "Moved out",
  move_in: "Moved in",
  count: "Stock counts",
  sample_out: "Samples to reps",
};

export function BatchPopup({ batchId, onClose }: { batchId: number; onClose: () => void }) {
  const query = useQuery({ queryKey: ["inventory", "batch", batchId], queryFn: () => api<BatchDetail>(`/api/inventory/batches/${batchId}`) });
  const data = query.data;
  const piece = data?.medicine.unit ?? "piece";
  return (
    <Dialog title={data ? `Batch ${data.batchNo}` : "Batch"} sub={data ? `${data.medicine.sku ? `${data.medicine.sku} · ` : ""}${data.medicine.name}` : undefined} onClose={onClose} wide>
      {!data ? (
        <PageState query={query} what="the batch" />
      ) : (
        <div className="flex flex-col gap-4 text-[13.5px]">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl bg-slate-50 px-4 py-3 sm:grid-cols-4">
            <Fact label="SKU">{data.medicine.sku ?? "—"}</Fact>
            <Fact label="Batch">{data.batchNo}</Fact>
            <Fact label="Expires">{dayLabel(data.expiresOn)}</Fact>
            <Fact label="Pieces that came">{data.came ? count(data.came.qty) : "—"}</Fact>
          </dl>

          <section>
            <h3 className="mb-1.5 text-[12px] font-semibold tracking-wide text-slate-500 uppercase">How it came</h3>
            {data.came ? (
              <p className="leading-relaxed text-slate-700">
                {data.came.order ? (
                  <>
                    Bought on{" "}
                    <Link to={`/purchases/orders/${data.came.order.id}`} className="font-semibold text-brand hover:underline">
                      {data.came.order.number}
                    </Link>{" "}
                    from <b>{data.came.order.vendor ?? "the vendor"}</b>
                    {data.came.receive ? ` (received as ${data.came.receive.number})` : ""}.{" "}
                  </>
                ) : (
                  <>Put on the shelf by hand (not bought on a purchase order){data.came.note ? `: ${data.came.note}` : ""}. </>
                )}
                {count(data.came.qty)} {piece}s into {data.came.warehouse ?? "the warehouse"} on <b>{dayLabel(data.came.on)}</b>
                {data.came.by ? (
                  <>
                    {" "}
                    by <b>{data.came.by}</b>
                  </>
                ) : (
                  ""
                )}
                .
              </p>
            ) : (
              <p className="text-slate-500">No record of it coming in (it came with the move from the old system).</p>
            )}
            <p className="mt-1 text-[12.5px] text-slate-500">
              The medicine was added to the list on {dayLabel(data.medicine.addedOn)}
              {data.medicine.addedBy ? ` by ${data.medicine.addedBy}` : " (who added it was not recorded then)"}.
            </p>
          </section>

          {data.cost && (
            <section>
              <h3 className="mb-1.5 text-[12px] font-semibold tracking-wide text-slate-500 uppercase">What it cost us</h3>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-[13px]">
                  <thead className="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2">What</th>
                      <th className="px-3 py-2 text-right">On the batch</th>
                      <th className="px-3 py-2 text-right">One {piece}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="px-3 py-2">
                        The vendor's price
                        {data.came?.order && data.came.order.currency !== "PHP" && (
                          <span className="text-slate-500">
                            {" "}
                            ({data.came.order.currency} {data.came.order.ratePerPiece} a piece, in pesos)
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{data.cost.pricePerPiece !== null && data.came ? peso(data.cost.pricePerPiece * data.came.qty) : "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{data.cost.pricePerPiece !== null ? peso(data.cost.pricePerPiece) : "—"}</td>
                    </tr>
                    {data.cost.extras.map((one) => (
                      <tr key={one.billId}>
                        <td className="px-3 py-2">
                          + {one.what ?? "Extra cost"}
                          <span className="text-slate-500">
                            {" "}
                            ·{" "}
                            <Link to={`/purchases/bills/${one.billId}`} className="text-brand hover:underline">
                              {one.number}
                            </Link>
                            {one.vendor ? ` · ${one.vendor}` : ""} · {peso(one.billAmount)} on the whole order
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{peso(one.onBatch)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{peso(one.perPiece)}</td>
                      </tr>
                    ))}
                    {data.cost.extras.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-3 py-2 text-slate-500">
                          No extra cost (freight, airfare, customs…) on it yet. Added on its purchase order, it is shared over the pieces here.
                        </td>
                      </tr>
                    )}
                    <tr className="bg-slate-50 font-semibold">
                      <td className="px-3 py-2.5">What it came to</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{data.cost.batchTotal !== null ? peso(data.cost.batchTotal) : "—"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{data.cost.perPiece !== null ? peso(data.cost.perPiece) : "Not known"}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="mt-1 text-[12px] text-slate-500">
                An extra cost is shared over the order's goods by their value, then over the pieces of each batch. Every sale of this batch is costed at its {piece} figure.
              </p>
            </section>
          )}

          <section className="grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="mb-1.5 text-[12px] font-semibold tracking-wide text-slate-500 uppercase">Where it is now</h3>
              {data.now.length ? (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {data.now.map((one) => (
                    <li key={one.warehouse} className="flex justify-between px-3 py-2">
                      <span>{one.warehouse}</span>
                      <b className="tabular-nums">{count(one.qty)}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">None left.</p>
              )}
            </div>
            <div>
              <h3 className="mb-1.5 text-[12px] font-semibold tracking-wide text-slate-500 uppercase">Where it went</h3>
              {data.went.length ? (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {data.went.map((one) => (
                    <li key={one.kind} className="flex justify-between px-3 py-2">
                      <span>{WENT[one.kind] ?? one.kind}</span>
                      <b className={`tabular-nums ${one.qty < 0 ? "text-bad" : "text-good"}`}>
                        {one.qty > 0 ? "+" : "−"}
                        {count(Math.abs(one.qty))}
                      </b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">Nothing out yet.</p>
              )}
              <Link to={`/inventory/trace?batch=${encodeURIComponent(data.batchNo)}`} className="mt-1.5 inline-block text-[12.5px] font-semibold text-brand hover:underline">
                Every customer it reached →
              </Link>
            </div>
          </section>
        </div>
      )}
    </Dialog>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className="mt-0.5 font-semibold text-slate-900">{children}</dd>
    </div>
  );
}
