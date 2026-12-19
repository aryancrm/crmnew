// What Dispatch's screens share: the dialogs that pack (batch by batch, nearest expiry first),
// ship, mark delivered, say a parcel came back, and add a tracking number.

import type { OrderDetail, PackPlan, ShipAddress } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Plus, Snowflake, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { ApiFailure, api } from "../api";
import { AmountField, asTyped, centavos, todayManila } from "../finance/parts";
import { PAPER_ACCEPT, uploadPaper } from "../photo";
import { Button, count, Dialog, Field, INPUT, inPacks, peso, Problem, useAction } from "../ui";
import { Notice } from "../notice";
import { AddressInput } from "../places/address-input";

/** Why a courier's parcel has no tracking number yet (the hub's "Not ready yet"). */
export const TRACKING_WAITS = [
  "Waiting for the waybill",
  "Waiting for the courier to pick it up",
  "Courier not assigned yet",
];

/** Why Dispatch holds an order (the hub's list); anything else is typed. */
export const DISPATCH_HOLDS = [
  "Out of stock",
  "Not enough stock",
  "Wrong item or quantity",
  "Address or receiver problem",
];

/** Where it goes, as the parcel's slip must say: checked before it leaves. */
export function DeliverTo({
  order,
  cold,
  hideAddress = false,
}: {
  order: OrderDetail["order"];
  cold: boolean;
  /** The Ship window types the address in its own field, under this box. */
  hideAddress?: boolean;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px]">
      <div className="text-xs font-semibold tracking-wide text-ink-2 uppercase">Deliver to</div>
      <div className="font-semibold">{order.receiver || order.customer}</div>
      {order.receiver && order.receiver !== order.customer && (
        <div className="text-ink-2">{order.customer}</div>
      )}
      {!hideAddress && <div>{order.deliveryAddress ?? "No delivery address on the order"}</div>}
      {/* The phone the slip is checked against (1 Dec, the order walk: the Ship window asked to match the
          phone and showed none): the receiver's, else the customer's on file; said when there is none. */}
      {order.receiverPhone || order.customerPhone ? (
        <div className="tabular-nums">{order.receiverPhone || order.customerPhone}</div>
      ) : (
        <div className="text-amber-800">No phone on the order or the customer's file: call the MedRep for one.</div>
      )}
      {cold && (
        <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">
          <Snowflake size={12} aria-hidden="true" /> Keep cold: styro box with ice packs
        </div>
      )}
    </div>
  );
}

export const COURIERS = [
  "LBC",
  "J&T Express",
  "Lalamove",
  "Grab Express",
  "2GO",
  "AP Cargo",
  "Ninja Van",
  "Flash Express",
];

/** Runs one of Dispatch's steps and re-reads the order screens. */
export function useDispatch() {
  const queries = useQueryClient();
  const action = useAction();
  async function send(path: string, body: unknown) {
    const done = await action.run(async () => {
      await api(path, { body });
    });
    await Promise.all([
      queries.invalidateQueries({ queryKey: ["orders"] }),
      queries.invalidateQueries({ queryKey: ["inventory"] }),
      queries.invalidateQueries({ queryKey: ["dispatch"] }),
    ]);
    return done;
  }
  return { ...action, send };
}

/** The photo of the signed delivery receipt, put on the order before it is marked delivered:
 *  nothing is delivered without it, and a photo that didn't upload is simply tried again (once
 *  on the order, it isn't sent twice). An order already holding one needs no new photo. */
function useReceipt(orderId: number) {
  const [photo, setPhotoState] = useState<File | null>(null);
  const [sent, setSent] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function upload(): Promise<boolean> {
    setProblem(null);
    if (!photo || sent === photo) return true;
    setBusy(true);
    try {
      await uploadPaper(orderId, "dr", photo);
      setSent(photo);
      return true;
    } catch (error) {
      setProblem(
        `The photo didn't upload (${error instanceof Error ? error.message : "no connection"}). Press the button again to retry.`,
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  return {
    photo,
    sent: Boolean(photo) && sent === photo,
    setPhoto: (file: File | null) => {
      setPhotoState(file);
      setProblem(null);
    },
    upload,
    problem,
    busy,
  };
}

function ReceiptPicker({
  receipt,
  error,
  onFile,
}: {
  receipt: ReturnType<typeof useReceipt>;
  error?: string;
  /** The signed receipt already on the order (added on its page): no second photo is asked. */
  onFile?: string | null;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <label
          className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border bg-white px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 ${error ? "border-rose-400" : "border-line"}`}
        >
          <Camera size={15} aria-hidden="true" />{" "}
          {receipt.photo ? "Change photo" : onFile ? "Another photo (not needed)" : "Photo of the signed receipt *"}
          <input
            type="file"
            accept={PAPER_ACCEPT}
            className="sr-only"
            onChange={(event) => {
              receipt.setPhoto(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
        </label>
        {/* Already on the order (20 Dec, the practical walk: the window asked again with a star). */}
        {!receipt.photo && onFile && (
          <span className="truncate text-[13px] text-emerald-700">Signed receipt on the order: {onFile}</span>
        )}
        {receipt.photo && (
          <span className="truncate text-[13px] text-ink-2">
            {receipt.photo.name}
            {receipt.sent && <span className="text-emerald-700"> · on the order</span>}
          </span>
        )}
      </div>
      {error && <span className="text-xs font-medium text-rose-700">{error}</span>}
    </div>
  );
}

const expiry = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** Pick each line's batches (nearest expiry first is filled in), then pack: the pieces come off
 *  the shelf into the box. */
export function PackDialog({
  orderId,
  code,
  onClose,
  onPacked,
}: {
  orderId: number;
  code: string;
  onClose: () => void;
  /** What follows a pack that went through (the Ship dialog); left out, the dialog just closes. */
  onPacked?: () => void;
}) {
  const plan = useQuery({
    queryKey: ["dispatch", "pack", orderId],
    queryFn: () => api<PackPlan>(`/api/dispatch/orders/${orderId}/pack`),
  });
  const work = useDispatch();
  const queries = useQueryClient();
  const detail = useQuery({
    queryKey: ["orders", "one", orderId],
    queryFn: () => api<OrderDetail>(`/api/orders/${orderId}`),
  });
  const cold = [
    ...new Set(detail.data?.items.filter((item) => item.cold).map((item) => item.medicine) ?? []),
  ];
  const [picks, setPicks] = useState<Record<number, { batchId: number; qty: string }[]>>({});
  useEffect(() => {
    if (plan.data)
      setPicks(
        Object.fromEntries(
          plan.data.lines.map((line) => [
            line.itemId,
            line.suggested.map((pick) => ({ batchId: pick.batchId, qty: String(pick.qty) })),
          ]),
        ),
      );
  }, [plan.data]);
  const data = plan.data;
  const short = data?.lines.filter((line) => line.short > 0) ?? [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = Object.entries(picks).flatMap(([itemId, rows]) =>
      rows.map((row) => ({ itemId: Number(itemId), batchId: row.batchId, qty: Number(row.qty) })),
    );
    if (await work.send(`/api/dispatch/orders/${orderId}/pack`, { picks: body })) (onPacked ?? onClose)();
  }

  /** The shelf can't fill it: held from here, so the box isn't a dead end (it only had Close). */
  async function holdShort() {
    if (!data) return;
    const why = `Not enough in ${data.warehouse} to pack: ${short
      .map((line) => `${line.medicine} ${line.qty - line.short} of ${line.qty}`)
      .join(", ")}. Ship it from another warehouse, or move stock here.`;
    const done = await work.run(async () => {
      try {
        // Short in the whole company: it waits for the stock, and is told when it comes in.
        await api(`/api/orders/${orderId}/hold`, { body: { stock: true } });
      } catch (error) {
        // Another warehouse has it: an ordinary hold saying what is missing here, for Management.
        if (!(error instanceof ApiFailure) || error.code !== "in_stock") throw error;
        await api(`/api/orders/${orderId}/hold`, { body: { reason: why } });
      }
    });
    await Promise.all([
      queries.invalidateQueries({ queryKey: ["orders"] }),
      queries.invalidateQueries({ queryKey: ["dispatch"] }),
    ]);
    if (done) onClose();
  }

  return (
    <Dialog title={`Pack · ${code}`} onClose={onClose} busy={work.busy}>
      {!data ? (
        <div className="text-[13px] text-ink-2">
          {plan.isError
            ? plan.error instanceof Error
              ? plan.error.message
              : "Couldn't read the shelf."
            : "Reading the shelf…"}
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="text-[13px] text-ink-2">
            {/* One full stop after a name that ends with its own (29 Nov, the full check:
                "Getmeds Philippines Inc.."). */}
            From <span className="font-semibold text-ink">{data.warehouse.replace(/\.+$/, "")}</span>. The batch that
            expires first is filled in; change it if the customer needs a longer expiry.
          </div>
          {cold.length > 0 && (
            <Notice icon={Snowflake} title="Keep cold">
              {cold.join(", ")} — into a styro box with ice packs.
            </Notice>
          )}
          {data.lines.map((line, index) => {
            const rows = picks[line.itemId] ?? [];
            const picked = rows.reduce((sum, row) => sum + (Number(row.qty) || 0), 0);
            const set = (next: { batchId: number; qty: string }[]) =>
              setPicks({ ...picks, [line.itemId]: next });
            return (
              <div key={line.itemId} className="rounded-xl border border-line-soft p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  {/* A free line is named so, beside its paid line of the same medicine (29 Nov, R5). */}
                  <div className="font-semibold">
                    {line.medicine}
                    {line.free && <span className="ml-1.5 text-[12px] font-semibold text-emerald-700">free</span>}
                  </div>
                  <div
                    className={`text-[13px] tabular-nums ${picked === line.qty ? "text-good" : "text-amber-800"}`}
                  >
                    {count(picked)} of {count(line.qty)} picked
                    {inPacks(line.qty, line.packSize)
                      ? ` · ${inPacks(line.qty, line.packSize)}`
                      : ""}
                  </div>
                </div>
                {line.short > 0 && (
                  <div className="mt-1.5 text-[13px] text-bad">
                    Only {count(line.qty - line.short)} in {data.warehouse} that haven't expired.
                    Move stock there first, or ask Management to ship it from another warehouse.
                  </div>
                )}
                <div className="mt-2 flex flex-col gap-2">
                  {rows.map((row, at) => (
                    <div key={`${row.batchId}-${at}`} className="flex items-center gap-2">
                      <select
                        aria-label={`Batch for ${line.medicine}`}
                        className={`${INPUT} min-w-0 flex-1`}
                        value={row.batchId}
                        onChange={(event) =>
                          set(
                            rows.map((item, i) =>
                              i === at ? { ...item, batchId: Number(event.target.value) } : item,
                            ),
                          )
                        }
                      >
                        {line.batches.map((option) => (
                          <option key={option.batchId} value={option.batchId}>
                            {option.batchNo} · expires {expiry(option.expiresOn)} ·{" "}
                            {count(option.onShelf)} on the shelf
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label="Pieces"
                        inputMode="numeric"
                        className={`${INPUT} w-24 tabular-nums`}
                        value={row.qty}
                        onChange={(event) =>
                          set(
                            rows.map((item, i) =>
                              i === at
                                ? { ...item, qty: event.target.value.replace(/\D/g, "") }
                                : item,
                            ),
                          )
                        }
                      />
                      <button
                        type="button"
                        aria-label="Remove this batch"
                        onClick={() => set(rows.filter((_, i) => i !== at))}
                        className="grid size-9 place-items-center rounded-lg text-slate-400 hover:bg-hover hover:text-slate-700"
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {line.batches.length > rows.length && (
                    <button
                      type="button"
                      onClick={() =>
                        set([
                          ...rows,
                          {
                            batchId:
                              line.batches.find(
                                (option) => !rows.some((row) => row.batchId === option.batchId),
                              )?.batchId ??
                              line.batches[0]?.batchId ??
                              0,
                            qty: String(Math.max(0, line.qty - picked)),
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 self-start text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      <Plus size={13} aria-hidden="true" /> Another batch
                    </button>
                  )}
                </div>
                {work.at(`lines.${index}`) && (
                  <div className="mt-1.5 text-[13px] text-bad">{work.at(`lines.${index}`)}</div>
                )}
              </div>
            );
          })}
          <Problem message={work.general(data.lines.map((_, index) => `lines.${index}`))} />
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <Button onClick={onClose} disabled={work.busy}>
              Close
            </Button>
            {short.length > 0 && (
              <Button variant="primary" onClick={holdShort} disabled={work.busy}>
                Hold it: not enough stock
              </Button>
            )}
            <Button type="submit" variant={short.length > 0 ? undefined : "primary"} disabled={work.busy || short.length > 0}>
              {work.busy ? "Packing…" : "Packed"}
            </Button>
          </div>
          <div className="-mt-1 text-right text-xs text-ink-2">
            {short.length > 0
              ? "Held until the stock is in (you and the MedRep are told), or for Management to ship it from another warehouse."
              : "These pieces come off the shelf now."}
          </div>
        </form>
      )}
    </Dialog>
  );
}

/** Who has it: a courier (tracking can follow), our rider, or it was picked up here. */
export function ShipDialog({
  orderId,
  code,
  onClose,
}: {
  orderId: number;
  code: string;
  onClose: () => void;
}) {
  const work = useDispatch();
  const [method, setMethod] = useState<"courier" | "rider" | "pickup">("courier");
  const [courier, setCourier] = useState(COURIERS[0] as string);
  const [other, setOther] = useState("");
  const [tracking, setTracking] = useState("");
  const [wait, setWait] = useState(TRACKING_WAITS[0] as string);
  const [waitOther, setWaitOther] = useState("");
  const [rider, setRider] = useState("");
  const [checked, setChecked] = useState(false);
  const [receivedBy, setReceivedBy] = useState("");
  const [day, setDay] = useState(todayManila());
  const receipt = useReceipt(orderId);
  const detail = useQuery({
    queryKey: ["orders", "one", orderId],
    queryFn: () => api<OrderDetail>(`/api/orders/${orderId}`),
  });
  // Where it goes (29 Nov, Aryan: "our own rider needs an address too; it fills itself from what was
  // given before, and Dispatch can edit it"): the order's address, else the customer's last on file;
  // Dispatch may change it here, even after the invoice (saved on the order, with a timeline line).
  const startAddress = useQuery({
    queryKey: ["dispatch", "address", orderId],
    queryFn: () => api<ShipAddress>(`/api/dispatch/orders/${orderId}/address`),
  });
  const [address, setAddress] = useState<string | null>(null);
  const typedAddress = address ?? startAddress.data?.address ?? "";
  // A courier and our rider both need it; only "Picked up here" needs none.
  const withoutAddress = method !== "pickup" && Boolean(startAddress.data) && !typedAddress.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (method === "pickup" && !(await receipt.upload())) return;
    const done =
      method === "pickup"
        ? await work.send(`/api/dispatch/orders/${orderId}/deliver`, {
            receivedBy,
            deliveredOn: day,
          })
        : await work.send(`/api/dispatch/orders/${orderId}/ship`, {
            method,
            courier: courier === "Other" ? other : courier,
            tracking,
            trackingWait: tracking.trim() ? null : wait === "Other" ? waitOther : wait,
            rider,
            addressChecked: checked,
            address: typedAddress.trim() || null,
          });
    if (done) onClose();
  }

  const choice = (key: typeof method, label: string) => (
    <label
      className={`flex flex-1 cursor-pointer items-center justify-center rounded-[10px] border px-3 py-2 text-sm font-semibold ${method === key ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-line text-slate-600 hover:bg-hover"}`}
    >
      <input
        type="radio"
        name="method"
        className="sr-only"
        checked={method === key}
        onChange={() => setMethod(key)}
      />
      {label}
    </label>
  );

  return (
    <Dialog title={`Ship · ${code}`} onClose={onClose} busy={work.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex gap-2">
          {choice("courier", "Courier")}
          {choice("rider", "Our rider")}
          {choice("pickup", "Picked up here")}
        </div>
        {method === "courier" && (
          <>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Field label="Courier" error={work.at("courier")}>
                {(field) => (
                  <select
                    {...field}
                    className={INPUT}
                    value={courier}
                    onChange={(event) => setCourier(event.target.value)}
                  >
                    {[...COURIERS, "Other"].map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                )}
              </Field>
              {courier === "Other" && (
                <Field label="Which courier" error={work.at("courier")}>
                  {(field) => (
                    <input
                      {...field}
                      className={INPUT}
                      value={other}
                      onChange={(event) => setOther(event.target.value)}
                    />
                  )}
                </Field>
              )}
            </div>
            <Field label="Tracking number" error={work.at("tracking")}>
              {(field) => (
                <input
                  {...field}
                  className={`${INPUT} font-mono`}
                  value={tracking}
                  onChange={(event) => setTracking(event.target.value)}
                />
              )}
            </Field>
            {!tracking.trim() && (
              <div className="flex flex-col gap-3 sm:flex-row">
                <Field label="Not ready yet? Why" error={work.at("trackingWait")}>
                  {(field) => (
                    <select
                      {...field}
                      className={INPUT}
                      value={wait}
                      onChange={(event) => setWait(event.target.value)}
                    >
                      {[...TRACKING_WAITS, "Other"].map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                  )}
                </Field>
                {wait === "Other" && (
                  <Field label="What is it waiting for" error={work.at("trackingWait")}>
                    {(field) => (
                      <input
                        {...field}
                        className={INPUT}
                        value={waitOther}
                        onChange={(event) => setWaitOther(event.target.value)}
                      />
                    )}
                  </Field>
                )}
              </div>
            )}
          </>
        )}
        {method === "rider" && (
          <Field label="Rider's name" error={work.at("rider")}>
            {(field) => (
              <input
                {...field}
                className={INPUT}
                value={rider}
                onChange={(event) => setRider(event.target.value)}
              />
            )}
          </Field>
        )}
        {method !== "pickup" && detail.data && (
          <div className="flex flex-col gap-2">
            <DeliverTo
              order={detail.data.order}
              cold={detail.data.items.some((item) => item.cold)}
              hideAddress
            />
            <AddressInput
              label={
                startAddress.data?.from === "last_order"
                  ? "Delivery address (from their last order: check it)"
                  : startAddress.data?.from === "customer"
                    ? "Delivery address (from their file: check it)"
                    : "Delivery address"
              }
              value={typedAddress}
              onChange={setAddress}
              error={work.at("address")}
            />
            {/* A courier and our rider need the address they take the parcel to (29 Nov); the server
                refuses it too. */}
            {withoutAddress && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-950">
                <b>Type where it goes</b>: {method === "courier" ? "a courier" : "our rider"} needs the delivery address.
                Or hand it over here (Picked up here).
              </div>
            )}
            <label className="flex items-start gap-2 text-[13px]">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-emerald-600"
                checked={checked}
                onChange={(event) => setChecked(event.target.checked)}
              />
              <span>
                I checked the address slip on the parcel against this: name, address and phone
                match.
              </span>
            </label>
            {work.at("addressChecked") && (
              <span className="text-xs font-medium text-rose-700">{work.at("addressChecked")}</span>
            )}
          </div>
        )}
        {method === "pickup" && (
          <ReceiptPicker receipt={receipt} error={receipt.problem ?? (receipt.photo ? undefined : work.at("proof"))} />
        )}
        {method === "pickup" && (
          <div className="flex flex-col gap-3 sm:flex-row">
            <Field label="Picked up by" error={work.at("receivedBy")}>
              {(field) => (
                <input
                  {...field}
                  className={INPUT}
                  value={receivedBy}
                  onChange={(event) => setReceivedBy(event.target.value)}
                />
              )}
            </Field>
            <Field label="On" error={work.at("deliveredOn")}>
              {(field) => (
                <input
                  {...field}
                  type="date"
                  max={todayManila()}
                  className={INPUT}
                  value={day}
                  onChange={(event) => setDay(event.target.value)}
                />
              )}
            </Field>
          </div>
        )}
        <Problem
          message={work.general([
            "courier",
            "tracking",
            "trackingWait",
            "addressChecked",
            "address",
            "rider",
            "receivedBy",
            "deliveredOn",
            "proof",
          ])}
        />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={work.busy}>
            Close
          </Button>
          <Button type="submit" variant="primary" disabled={work.busy || receipt.busy || withoutAddress}>
            {receipt.busy
              ? "Uploading photo…"
              : work.busy
                ? "Saving…"
                : method === "pickup"
                  ? "Picked up"
                  : "Shipped"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The customer has it: who received it, when, and the photo of the signed delivery receipt. */
export function DeliverDialog({
  orderId,
  code,
  collect,
  carrier,
  onClose,
}: {
  orderId: number;
  code: string;
  /** Cash on delivery still to collect (centavos), if it is that kind of order. */
  collect?: number | null;
  /** Who carried it (the rider, the courier): who has the cash, unless said otherwise. */
  carrier?: string | null;
  onClose: () => void;
}) {
  const work = useDispatch();
  const [receivedBy, setReceivedBy] = useState("");
  const [day, setDay] = useState(todayManila());
  const [note, setNote] = useState("");
  const receipt = useReceipt(orderId);
  // The order's own papers: a signed receipt added on its page already counts.
  const papers = useQuery({
    queryKey: ["orders", "one", orderId],
    queryFn: () => api<OrderDetail>(`/api/orders/${orderId}`),
  });
  const receiptOnFile = papers.data?.papers.find((paper) => paper.kind === "dr")?.name ?? null;
  // Cash on delivery (Aryan, 19 Nov): how much the rider or courier collected and who has it;
  // Finance records the payment once it is in the bank. Unticked, it is noted later.
  const cod = Boolean(collect && collect > 0);
  const [collected, setCollected] = useState(true);
  const [cash, setCash] = useState(asTyped(collect ?? 0));
  const [cashWith, setCashWith] = useState(carrier ?? "");

  async function submit(event: FormEvent) {
    event.preventDefault();
    // The photo goes on the order first: if it fails, nothing is marked and the button retries.
    if (!(await receipt.upload())) return;
    if (
      !(await work.send(`/api/dispatch/orders/${orderId}/deliver`, {
        receivedBy,
        deliveredOn: day,
        note,
        ...(cod && collected ? { cod: { amount: centavos(cash), by: cashWith } } : {}),
      }))
    )
      return;
    onClose();
  }

  return (
    <Dialog title={`Delivered · ${code}`} onClose={onClose} busy={work.busy || receipt.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Field label="Received by" error={work.at("receivedBy")}>
            {(field) => (
              <input
                {...field}
                className={INPUT}
                placeholder="Name on the signed receipt"
                value={receivedBy}
                onChange={(event) => setReceivedBy(event.target.value)}
              />
            )}
          </Field>
          <Field label="Delivered on" error={work.at("deliveredOn")}>
            {(field) => (
              <input
                {...field}
                type="date"
                max={todayManila()}
                className={INPUT}
                value={day}
                onChange={(event) => setDay(event.target.value)}
              />
            )}
          </Field>
        </div>
        <ReceiptPicker
          receipt={receipt}
          onFile={receiptOnFile}
          error={receipt.problem ?? (receipt.photo ? undefined : work.at("proof"))}
        />
        {cod && (
          <fieldset className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3">
            <legend className="px-1 text-[13px] font-semibold text-amber-900">
              Cash on delivery: {peso(collect ?? 0)} to collect
            </legend>
            <label className="flex items-center gap-2 text-[13px] text-slate-800">
              <input type="checkbox" checked={collected} onChange={(event) => setCollected(event.target.checked)} />
              The cash was collected
            </label>
            {collected ? (
              <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                <AmountField label="Cash collected" value={cash} onChange={setCash} error={work.at("amount")} />
                <Field label="Who has the cash" error={work.at("by")}>
                  {(field) => (
                    <input
                      {...field}
                      className={INPUT}
                      placeholder="The rider, or the courier (LBC, J&T…)"
                      value={cashWith}
                      onChange={(event) => setCashWith(event.target.value)}
                    />
                  )}
                </Field>
              </div>
            ) : (
              <p className="mt-2 text-[12px] text-amber-900">Note it from Delivered when the cash comes in.</p>
            )}
            <p className="mt-2 text-[12px] text-slate-600">Finance records the payment once the money is in the bank.</p>
          </fieldset>
        )}
        <Field label="Note (optional)" error={work.at("note")}>
          {(field) => (
            <input
              {...field}
              className={INPUT}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <Problem message={work.general(["receivedBy", "deliveredOn", "note", "proof", "amount", "by"])} />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={work.busy}>
            Close
          </Button>
          <Button type="submit" variant="primary" disabled={work.busy || receipt.busy}>
            {receipt.busy ? "Uploading photo…" : work.busy ? "Saving…" : "Delivered"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** A short form with one box: why a parcel came back, why a box is opened, a tracking number. */
export function OneLineDialog({
  title,
  label,
  hint,
  path,
  field: name,
  button,
  danger,
  onClose,
}: {
  title: string;
  label: string;
  hint?: string;
  path: string;
  field: "reason" | "tracking";
  button: string;
  danger?: boolean;
  onClose: () => void;
}) {
  const work = useDispatch();
  const [value, setValue] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await work.send(path, { [name]: value })) onClose();
  }
  return (
    <Dialog title={title} onClose={onClose} busy={work.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {hint && <div className="text-[13px] text-ink-2">{hint}</div>}
        <Field label={label} error={work.at(name)}>
          {(field) => (
            <input
              {...field}
              className={`${INPUT} ${name === "tracking" ? "font-mono" : ""}`}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </Field>
        <Problem message={work.general([name])} />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={work.busy}>
            Close
          </Button>
          <Button type="submit" variant={danger ? "danger" : "primary"} disabled={work.busy}>
            {work.busy ? "Saving…" : button}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The cash a delivered cash-on-delivery order's rider or courier collected, noted after the
 *  delivery (Aryan, 19 Nov): how much and who has it. Finance records the payment once it is in
 *  the bank. */
export function CodCashDialog({
  orderId,
  code,
  collect,
  carrier,
  onClose,
}: {
  orderId: number;
  code: string;
  collect: number;
  carrier?: string | null;
  onClose: () => void;
}) {
  const work = useDispatch();
  const [cash, setCash] = useState(asTyped(collect));
  const [cashWith, setCashWith] = useState(carrier ?? "");
  const [note, setNote] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await work.send(`/api/dispatch/orders/${orderId}/cod`, { amount: centavos(cash), by: cashWith, note })) onClose();
  }
  return (
    <Dialog title={`Cash on delivery · ${code}`} onClose={onClose} busy={work.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-[13px] text-slate-600">
          {peso(collect)} to collect. Say how much came in and who has it: Finance records the payment once the
          money is in the bank.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <AmountField label="Cash collected" value={cash} onChange={setCash} error={work.at("amount")} />
          <Field label="Who has the cash" error={work.at("by")}>
            {(field) => (
              <input
                {...field}
                className={INPUT}
                placeholder="The rider, or the courier (LBC, J&T…)"
                value={cashWith}
                onChange={(event) => setCashWith(event.target.value)}
              />
            )}
          </Field>
        </div>
        <Field label="Note (optional)" error={work.at("note")}>
          {(field) => (
            <input {...field} className={INPUT} value={note} onChange={(event) => setNote(event.target.value)} />
          )}
        </Field>
        <Problem message={work.general(["amount", "by", "note"])} />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={work.busy}>
            Close
          </Button>
          <Button type="submit" variant="primary" disabled={work.busy}>
            {work.busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Which of Dispatch's dialogs is open over a screen. */
export type DispatchAsk = {
  what: "pack" | "ship" | "deliver" | "failed" | "unpack" | "tracking" | "cod";
  orderId: number;
  code: string;
  /** Cash on delivery still to collect, and who carried it (for Delivered and the cash note). */
  collect?: number | null;
  carrier?: string | null;
} | null;

export function DispatchDialogs({ ask, onClose }: { ask: DispatchAsk; onClose: () => void }) {
  // One job leads to the next (Aryan, 23 Nov): Packed opens the same order's Ship dialog, where
  // the courier and tracking go in; closing it leaves the order packed, to ship later.
  const [shipNext, setShipNext] = useState<number | null>(null);
  if (!ask) return null;
  const { what, orderId, code, collect, carrier } = ask;
  const closeAll = () => {
    setShipNext(null);
    onClose();
  };
  if (what === "pack" && shipNext !== orderId)
    return <PackDialog orderId={orderId} code={code} onClose={onClose} onPacked={() => setShipNext(orderId)} />;
  if (what === "ship" || what === "pack") return <ShipDialog orderId={orderId} code={code} onClose={closeAll} />;
  if (what === "deliver")
    return <DeliverDialog orderId={orderId} code={code} collect={collect} carrier={carrier} onClose={onClose} />;
  if (what === "cod")
    return <CodCashDialog orderId={orderId} code={code} collect={collect ?? 0} carrier={carrier} onClose={onClose} />;
  if (what === "failed")
    return (
      <OneLineDialog
        title={`Didn't reach the customer · ${code}`}
        label="What happened"
        hint="The parcel is back with us, still packed. It can be shipped again or unpacked."
        path={`/api/dispatch/orders/${orderId}/failed`}
        field="reason"
        button="It came back"
        danger
        onClose={onClose}
      />
    );
  if (what === "unpack")
    return (
      <OneLineDialog
        title={`Unpack · ${code}`}
        label="Why (optional)"
        hint="Its pieces go back on the shelf they came from, and it waits to be packed again."
        path={`/api/dispatch/orders/${orderId}/unpack`}
        field="reason"
        button="Unpack"
        onClose={onClose}
      />
    );
  return (
    <OneLineDialog
      title={`Tracking number · ${code}`}
      label="Tracking number"
      path={`/api/dispatch/orders/${orderId}/tracking`}
      field="tracking"
      button="Save"
      onClose={onClose}
    />
  );
}
