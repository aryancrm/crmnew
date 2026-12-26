// Stock at pharmacies (16 Dec, Aryan): our medicine given to pharmacies and drugstores, still ours,
// billed on their report of what sold; taken back when we run short. Many pharmacies, so one is
// picked from a list; its stock, what it reported sold (each report an order Management approves
// and Finance invoices), and the three things done with it: send stock, take it back, their report.

import type { ConsignmentPage, CustomerList } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, PackageMinus, PackagePlus, Plus, Receipt } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { PickOne } from "../combo-pick";
import { Button, Card, count, Dialog, PageHead, PageState, Pill, Problem, peso, useAction } from "../ui";
import { ManyLinesDialog } from "./many";

type Pharmacy = ConsignmentPage["pharmacies"][number];
const KIND_LABEL: Record<string, string> = { own: "Ours: sold and shipped from", consignment: "At a pharmacy (consignment)", held: "Not for sale (expired, damaged)" };
const STATUS: Record<string, string> = {
  pending_approval: "With Management",
  finance_check: "With Finance",
  ready_for_invoice: "To invoice",
  ready_for_dispatch: "To pack",
  packing: "Packed",
  shipped: "Done",
  completed: "Done",
  cancelled: "Cancelled",
  on_hold: "On hold",
  exception: "On hold",
};

export function Pharmacies() {
  const query = useQuery({ queryKey: ["inventory", "consignment"], queryFn: () => api<ConsignmentPage>("/api/inventory/consignment") });
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState<null | "add" | "send" | "back" | "sold">(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the stock at pharmacies" />;
  const picked = data.pharmacies.find((one) => String(one.warehouseId) === params.get("at")) ?? data.pharmacies[0] ?? null;
  const pieces = data.pharmacies.reduce((sum, one) => sum + one.pieces, 0);
  const value = data.can.cost ? data.pharmacies.reduce((sum, one) => sum + (one.value ?? 0), 0) : null;
  const close = () => setOpen(null);

  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Stock at pharmacies"
        sub="Our medicine at pharmacies and drugstores: still ours, never physically available, billed on their report of what sold."
        actions={
          data.can.manage && (
            <Button variant="primary" onClick={() => setOpen("add")}>
              <Plus size={16} aria-hidden="true" /> Add a pharmacy
            </Button>
          )
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Figure label="Pharmacies holding our stock" value={count(data.pharmacies.length)} />
        <Figure label="Pieces at pharmacies" value={count(pieces)} />
        {value !== null && <Figure label="What it cost us" value={peso(value)} />}
      </div>

      {data.pharmacies.length === 0 ? (
        <Card className="p-6 text-center text-[14px] text-slate-600">
          No pharmacy holds our stock yet. Add a pharmacy, then send it stock with a transfer.
        </Card>
      ) : (
        <Card className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-[18rem] flex-1 flex-col gap-1">
              <span className="text-[12px] font-semibold text-slate-600">Pharmacy</span>
              <PickOne
                label="Pharmacy"
                placeholder="Type or pick the pharmacy"
                rows={data.pharmacies.map((one) => ({
                  key: String(one.warehouseId),
                  label: one.name,
                  sub: `${count(one.pieces)} pieces · ${count(one.medicines)} medicines${one.customer ? "" : " · not tied to a customer"}`,
                }))}
                value={picked ? String(picked.warehouseId) : null}
                onPick={(row) => row && setParams({ at: row.key }, { replace: true })}
              />
            </label>
            {picked && data.can.manage && (
              <div className="flex flex-wrap gap-2">
                {/* Moving stock is the stock desks' (25 Dec 2026: the Admin saw both and was refused). */}
                {data.can.move && (
                  <>
                    <Button onClick={() => setOpen("send")}>
                      <PackagePlus size={16} aria-hidden="true" /> Send stock
                    </Button>
                    <Button onClick={() => setOpen("back")} disabled={!picked.pieces}>
                      <PackageMinus size={16} aria-hidden="true" /> Take back
                    </Button>
                  </>
                )}
                <Button
                  variant="primary"
                  onClick={() => setOpen("sold")}
                  disabled={!picked.pieces || !picked.customerId}
                  title={picked.customerId ? undefined : "Not one pharmacy: move its stock to each pharmacy first"}
                >
                  <Receipt size={16} aria-hidden="true" /> They sold… (their report)
                </Button>
              </div>
            )}
          </div>
          {picked && <PharmacyStock one={picked} />}
        </Card>
      )}

      <Card className="p-4">
        <h2 className="mb-1 text-base font-bold">What each warehouse is</h2>
        <p className="mb-3 text-[13px] text-slate-600">
          Only our own warehouses count as physically available and ship orders. A pharmacy's stock and stock not for sale are kept apart.
        </p>
        <WarehouseKinds data={data} />
      </Card>

      {open === "add" && <AddPharmacy onClose={close} onAdded={(id) => setParams({ at: String(id) }, { replace: true })} />}
      {open === "send" && picked && <ManyLinesDialog kind="transfer" startTo={picked.warehouseId} onClose={close} />}
      {open === "back" && picked && <ManyLinesDialog kind="transfer" startFrom={picked.warehouseId} onClose={close} />}
      {open === "sold" && picked && <SoldReport one={picked} onClose={close} />}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-slate-200 bg-white p-3">
      <span className="text-[12px] text-slate-500">{label}</span>
      <span className="text-xl font-bold tabular-nums text-slate-900">{value}</span>
    </div>
  );
}

function PharmacyStock({ one }: { one: Pharmacy }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <div>
        <h3 className="mb-1.5 text-[12px] font-semibold tracking-wide text-slate-500 uppercase">
          What it holds{one.customer ? ` · ${one.customer}` : ""}
        </h3>
        {one.lines.length ? (
          <table className="w-full text-[13.5px]">
            <thead className="text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th className="border-b border-slate-200 py-2 pr-3">Medicine</th>
                <th className="border-b border-slate-200 py-2 text-right">Pieces</th>
              </tr>
            </thead>
            <tbody>
              {one.lines.map((line) => (
                <tr key={line.medicineId} className="border-b border-slate-100 last:border-b-0">
                  <td className="py-2 pr-3">
                    <Link to={`/medicines/${line.medicineId}`} className="font-semibold text-brand-dark hover:underline">
                      {line.medicine}
                    </Link>
                    {line.sku && <span className="ml-2 font-mono text-[11px] text-slate-500">{line.sku}</span>}
                  </td>
                  <td className="py-2 text-right tabular-nums">{count(line.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-[13px] text-slate-500">Nothing there now. Send stock to it with a transfer.</p>
        )}
        {!one.customer && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
            This warehouse is not one pharmacy (the old system's Consignment warehouse): its sales can't be billed from here. Add each pharmacy, move its stock to it, then record its sales.
          </p>
        )}
      </div>
      <div>
        <h3 className="mb-1.5 text-[12px] font-semibold tracking-wide text-slate-500 uppercase">Its reports of what sold</h3>
        {one.reports.length ? (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {one.reports.map((report) => (
              <li key={report.id}>
                <Link to={`/orders/${report.id}`} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50">
                  <span className="flex flex-col">
                    <span className="font-semibold whitespace-nowrap text-brand-dark">{report.code}</span>
                    <span className="text-[12px] text-slate-500">{report.on}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums">{peso(report.total)}</span>
                    <Pill tone={report.status === "cancelled" ? "bad" : report.status === "completed" || report.status === "shipped" ? "good" : "plain"}>
                      {STATUS[report.status] ?? report.status}
                    </Pill>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-slate-500">
            None yet. When the pharmacy says what it sold, press "They sold…": it becomes their order, Management approves it, Finance bills it.
          </p>
        )}
      </div>
    </div>
  );
}

function SoldReport({ one, onClose }: { one: Pharmacy; onClose: () => void }) {
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const [sold, setSold] = useState<Record<number, string>>({});
  const [note, setNote] = useState("");
  const lines = one.lines.map((line) => ({ medicineId: line.medicineId, qty: Number(sold[line.medicineId] || 0) })).filter((line) => line.qty > 0);
  async function submit(event: FormEvent) {
    event.preventDefault();
    let made = 0;
    const done = await action.run(async () => {
      made = (await api<{ orderId: number }>(`/api/inventory/consignment/${one.warehouseId}/sold`, { body: { lines, note: note.trim() || null } })).orderId;
    });
    if (!done) return;
    await queries.invalidateQueries({ queryKey: ["inventory"] });
    navigate(`/orders/${made}`);
  }
  return (
    <Dialog title={`What ${one.name} sold`} onClose={onClose} busy={action.busy} wide>
      <form onSubmit={submit} className="flex flex-col gap-4 text-[13.5px]">
        <p className="text-slate-600">
          Type the pieces of each medicine their report says sold. It becomes their order at their price: Management approves it, Finance bills it, and the pieces come off this pharmacy's stock when it is packed.
        </p>
        <table className="w-full">
          <thead className="text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <tr>
              <th className="border-b border-slate-200 py-2 pr-3">Medicine</th>
              <th className="border-b border-slate-200 py-2 text-right">They hold</th>
              <th className="w-32 border-b border-slate-200 py-2 pl-3 text-right">Sold</th>
            </tr>
          </thead>
          <tbody>
            {one.lines.map((line) => {
              const typed = Number(sold[line.medicineId] || 0);
              return (
                <tr key={line.medicineId} className="border-b border-slate-100 last:border-b-0">
                  <td className="py-2 pr-3 font-medium">{line.medicine}</td>
                  <td className="py-2 text-right tabular-nums">{count(line.qty)}</td>
                  <td className="py-1.5 pl-3">
                    <input
                      aria-label={`${line.medicine}: sold`}
                      inputMode="numeric"
                      placeholder="0"
                      value={sold[line.medicineId] ?? ""}
                      onChange={(event) => setSold({ ...sold, [line.medicineId]: event.target.value.replace(/[^0-9]/g, "") })}
                      className={`w-full rounded-lg border px-3 py-2 text-right tabular-nums outline-none focus:ring-2 focus:ring-brand/20 ${typed > line.qty ? "border-rose-400" : "border-slate-300 focus:border-brand"}`}
                    />
                    {typed > line.qty && <span className="text-[11.5px] text-rose-700">They hold {count(line.qty)}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-slate-600">Note (optional)</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Their report of 15 Dec…" className="rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" />
        </label>
        {action.problem && <Problem message={action.problem.message} />}
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-600">{count(lines.reduce((sum, line) => sum + line.qty, 0))} pieces on {count(lines.length)} {lines.length === 1 ? "medicine" : "medicines"}</span>
          <div className="flex gap-2">
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={!lines.length || action.busy}>
              Make their order
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

function AddPharmacy({ onClose, onAdded }: { onClose: () => void; onAdded: (warehouseId: number) => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [find, setFind] = useState("");
  const [asked, setAsked] = useState("");
  const [customer, setCustomer] = useState<{ id: number; name: string } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setAsked(find.trim()), 250);
    return () => clearTimeout(timer);
  }, [find]);
  const customers = useQuery({
    queryKey: ["customers", "pick", asked],
    queryFn: () => api<CustomerList>(`/api/customers?q=${encodeURIComponent(asked)}`),
    enabled: asked.length >= 2,
  });
  const rows = (customers.data?.rows ?? [])
    .filter((one) => one.kind !== "patient" && one.kind !== "doctor")
    .map((one) => ({ key: String(one.id), label: one.name, sub: [one.code, one.city].filter(Boolean).join(" · ") }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!customer) return;
    let id = 0;
    const done = await action.run(async () => {
      id = (await api<{ warehouseId: number }>("/api/inventory/consignment/pharmacies", { body: { customerId: customer.id } })).warehouseId;
    });
    if (!done) return;
    await queries.invalidateQueries({ queryKey: ["inventory"] });
    onAdded(id);
    onClose();
  }
  return (
    <Dialog title="Add a pharmacy that holds our stock" onClose={onClose} busy={action.busy}>
      {/* Tall enough for the customer list to open inside it. */}
      <form onSubmit={submit} className="flex min-h-[22rem] flex-col gap-4 text-[13.5px]">
        <p className="text-slate-600">Pick the pharmacy or drugstore from the customers. It gets a warehouse of its own; send it stock with "Send stock".</p>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-slate-600">Pharmacy</span>
          <PickOne
            free
            label="Pharmacy"
            placeholder="Type two letters of its name"
            rows={rows}
            value={customer ? String(customer.id) : null}
            text={find}
            onPick={(row, typed) => {
              setFind(typed);
              setCustomer(row ? { id: Number(row.key), name: row.label } : null);
            }}
          />
        </label>
        {action.problem && <Problem message={action.problem.message} />}
        <div className="mt-auto flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={!customer || action.busy}>
            Add the pharmacy
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function WarehouseKinds({ data }: { data: ConsignmentPage }) {
  const queries = useQueryClient();
  const action = useAction();
  const change = (id: number, kind: string) =>
    void action.run(async () => {
      await api(`/api/inventory/warehouses/${id}/kind`, { body: { kind } });
      await queries.invalidateQueries({ queryKey: ["inventory"] });
    });
  const [name, setName] = useState("");
  const add = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await api("/api/inventory/warehouses", { body: { name } });
      setName("");
      await queries.invalidateQueries({ queryKey: ["inventory"] });
    });
  };
  return (
    <div className="flex flex-col gap-2">
      {action.problem && <Problem message={action.problem.message} />}
      {data.can.manage && (
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-label="New warehouse's name"
            placeholder="New warehouse's name"
            maxLength={80}
            className="h-9 w-64 max-w-full rounded-md border border-input bg-background px-3 text-sm"
          />
          <Button type="submit" disabled={name.trim().length < 2 || action.busy}>
            <Plus size={15} /> Add warehouse
          </Button>
        </form>
      )}
      <table className="w-full text-[13.5px]">
        <thead className="text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th className="border-b border-slate-200 py-2 pr-3">Warehouse</th>
            <th className="border-b border-slate-200 py-2 pr-3 text-right">Pieces</th>
            <th className="w-80 border-b border-slate-200 py-2">What it is</th>
          </tr>
        </thead>
        <tbody>
          {data.warehouses.map((one) => (
            <tr key={one.id} className="border-b border-slate-100 last:border-b-0">
              <td className="py-2 pr-3 font-medium">
                {one.name}
                {one.customer && one.customer !== one.name && <span className="ml-2 text-[12px] text-slate-500">{one.customer}</span>}
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{count(one.pieces)}</td>
              <td className="py-1.5">
                {data.can.manage && !one.customer ? (
                  <PickOne
                    label={`${one.name}: what it is`}
                    placeholder="What it is"
                    rows={Object.entries(KIND_LABEL).map(([key, label]) => ({ key, label }))}
                    value={one.kind}
                    onPick={(row) => {
                      if (row && row.key !== one.kind) change(one.id, row.key);
                    }}
                  />
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-slate-700">
                    {one.kind === "consignment" && <ArrowLeftRight size={14} aria-hidden="true" />}
                    {KIND_LABEL[one.kind]}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
