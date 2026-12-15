// Marketing activities: the request form, as the old system's (docs/FROM-GETMEDS-SYSTEM.md 1): the
// activity, its dates and fund, the clients tagged with their sales targets (adding up to the fund ×
// 10), the products expected to sell (the expected ROMI), what the fund is for with the bank details,
// and the papers. The same form resubmits a returned request.

import {
  ACTIVITY_TYPES,
  commitmentDate,
  evenTargets,
  type MaChoices,
  type MaDetail,
  REQUEST_TYPES,
  type RequestType,
  ROI_TARGET_MULTIPLIER,
  romiOf,
} from "@2mg/api/marketing";
import type { Catalogue, CustomerList } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Paperclip, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { Button, Card, dayLabel, Field, PageHead, PageState, peso, Problem, useAction } from "../ui";
import { centavosOf, pesosText } from "./parts";

type ClientLine = { customerId: number; name: string; target: string };
type ProductLine = { key: number; medicineId: number | null; name: string; price: string; discountPct: string; qty: string };

const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

export function MarketingForm() {
  const { id } = useParams();
  const resubmit = Boolean(id);
  const choices = useQuery({ queryKey: ["marketing", "choices"], queryFn: () => api<MaChoices>("/api/marketing/choices") });
  const existing = useQuery({
    queryKey: ["marketing", Number(id)],
    queryFn: () => api<MaDetail>(`/api/marketing/${id}`),
    enabled: resubmit,
  });
  if (!choices.data) return <PageState query={choices} what="the form" />;
  if (resubmit && !existing.data) return <PageState query={existing} what="the request" />;
  return <TheForm choices={choices.data} existing={existing.data ?? null} />;
}

function TheForm({ choices, existing }: { choices: MaChoices; existing: MaDetail | null }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { busy, run, at, general, problem } = useAction();
  const otherOf = existing?.types.find((one) => one.startsWith("Other: "));

  const [departmentId, setDepartmentId] = useState<number | "">(existing?.department.id ?? choices.myDepartment?.id ?? "");
  const [area, setArea] = useState(existing?.area ?? "");
  const [dateNeeded, setDateNeeded] = useState(existing?.dateNeeded ?? "");
  const [types, setTypes] = useState<string[]>(
    existing ? [...existing.types.filter((one) => !one.startsWith("Other: ")), ...(otherOf ? ["Other"] : [])] : [],
  );
  const [other, setOther] = useState(otherOf?.slice(7) ?? "");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [purpose, setPurpose] = useState(existing?.purpose ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [personnel, setPersonnel] = useState(existing?.personnelIncluded ?? "");
  const [targetClient, setTargetClient] = useState(existing?.targetClient ?? "");
  const [targetLocation, setTargetLocation] = useState(existing?.targetLocation ?? "");
  const [attendees, setAttendees] = useState(existing ? String(existing.attendees) : "");
  const [startDate, setStartDate] = useState(existing?.startDate ?? "");
  const [endDate, setEndDate] = useState(existing?.endDate ?? "");
  const [fund, setFund] = useState(existing ? pesosText(existing.fundRequested) : "");
  const [clients, setClients] = useState<ClientLine[]>(
    existing?.clients.map((one) => ({ customerId: one.customerId, name: one.name, target: pesosText(one.target) })) ?? [],
  );
  const nextKey = useRef(100);
  const [products, setProducts] = useState<ProductLine[]>(
    existing?.products.map((one, index) => ({
      key: index + 1,
      medicineId: one.medicineId,
      name: one.name,
      price: pesosText(one.price),
      discountPct: String(one.discountPct),
      qty: String(one.qty),
    })) ?? [],
  );
  const [returnsPct, setReturnsPct] = useState(existing ? String(existing.returnsPct) : "0");
  const [roiRemarks, setRoiRemarks] = useState(existing?.roiRemarks ?? "");
  const [requestType, setRequestType] = useState<RequestType>(existing?.requestType ?? "cash_advance");
  const [bankAccountName, setBankAccountName] = useState(existing?.bank.accountName ?? "");
  const [bankAccountNumber, setBankAccountNumber] = useState(existing?.bank.accountNumber ?? "");
  const [bankName, setBankName] = useState(existing?.bank.bankName ?? "");
  const [files, setFiles] = useState<{ kind: "request" | "receipt" | "acknowledgement"; file: File }[]>([]);
  const [note, setNote] = useState("");

  const department = choices.departments.find((one) => one.id === departmentId);
  const fundCentavos = centavosOf(fund);
  const expected = Number.isNaN(fundCentavos) ? 0 : fundCentavos * ROI_TARGET_MULTIPLIER;
  const targetsTotal = clients.reduce((sum, one) => sum + (centavosOf(one.target) || 0), 0);
  const targetsOff = clients.length > 0 && Math.abs(targetsTotal - expected) > 10;
  const romi = romiOf(
    Number.isNaN(fundCentavos) ? 0 : fundCentavos,
    Number(returnsPct) || 0,
    products.map((one) => ({ price: centavosOf(one.price) || 0, discountPct: Number(one.discountPct) || 0, qty: Number(one.qty) || 0, vatPct: 12, unitCost: null })),
  );

  const splitEvenly = () => {
    const parts = evenTargets(expected, clients.length);
    setClients((now) => now.map((one, index) => ({ ...one, target: pesosText(parts[index] ?? 0) })));
  };

  async function send() {
    const data = {
      departmentId: Number(departmentId) || 0,
      area: area || null,
      dateNeeded: dateNeeded || null,
      types,
      other: types.includes("Other") ? other : null,
      title,
      purpose,
      description,
      personnelIncluded: personnel || null,
      targetClient,
      targetLocation,
      attendees: Number(attendees) || 0,
      startDate,
      endDate,
      fund: Number.isNaN(fundCentavos) ? 0 : fundCentavos,
      clients: clients.map((one) => ({ customerId: one.customerId, target: centavosOf(one.target) || 0 })),
      products: products.map((one) => ({
        medicineId: one.medicineId,
        name: one.name,
        price: centavosOf(one.price) || 0,
        discountPct: Number(one.discountPct) || 0,
        qty: Number(one.qty) || 0,
      })),
      returnsPct: Number(returnsPct) || 0,
      roiRemarks,
      requestType,
      bankAccountName: bankAccountName || null,
      bankAccountNumber: bankAccountNumber || null,
      bankName: bankName || null,
      note: note || null,
    };
    const form = new FormData();
    form.append("data", JSON.stringify(data));
    for (const one of files) form.append(one.kind, one.file);
    await run(async () => {
      if (existing) {
        await api(`/api/marketing/${existing.id}/resubmit`, { body: form });
        await queryClient.invalidateQueries({ queryKey: ["marketing"] });
        navigate(`/marketing/${existing.id}`);
      } else {
        const made = await api<{ id: number; code: string }>("/api/marketing", { body: form });
        await queryClient.invalidateQueries({ queryKey: ["marketing"] });
        navigate(`/marketing/${made.id}`);
      }
    });
  }

  const shown = ["departmentId", "types", "other", "title", "purpose", "description", "targetClient", "targetLocation", "attendees", "startDate", "endDate", "dateNeeded", "fund", "clients", "returnsPct", "requestType", "bankAccountName", "bankAccountNumber", "bankName", "files"];
  const productField = problem?.field?.startsWith("products.") ? problem.message : undefined;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHead
        title={existing ? `Resubmit ${existing.code}` : "New marketing activity"}
        sub={
          existing
            ? "Change what was asked, then send it up the line again from the first approver."
            : "It goes to your Team Lead, then your Head, then Finance releases the fund."
        }
        actions={
          <Link to={existing ? `/marketing/${existing.id}` : "/marketing"} className="font-semibold text-slate-700 hover:bg-slate-100">
            Cancel
          </Link>
        }
      />
      {existing?.steps.some((one) => one.status === "returned") && (
        <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
          <span className="font-semibold">Returned: </span>
          {existing.steps.filter((one) => one.status === "returned").at(-1)?.note ?? existing.financeNote ?? "see the request's history."}
        </div>
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Section n={1} title="The activity">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Department" error={at("departmentId")}>
              {(props) => (
                <select {...props} className="field" value={departmentId} onChange={(event) => setDepartmentId(Number(event.target.value) || "")}>
                  <option value="">Choose…</option>
                  {choices.departments.map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Area (optional)">
              {(props) => <input {...props} className="field" value={area} onChange={(event) => setArea(event.target.value)} />}
            </Field>
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-xs font-semibold text-slate-600">Type of activity</legend>
            <div className="flex flex-wrap gap-1.5">
              {[...ACTIVITY_TYPES, "Other"].map((one) => {
                const on = types.includes(one);
                return (
                  <label
                    key={one}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-[13px] transition-colors ${on ? "border-brand bg-brand text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={on}
                      onChange={() => setTypes((now) => (on ? now.filter((type) => type !== one) : [...now, one]))}
                    />
                    {one}
                  </label>
                );
              })}
            </div>
            {at("types") && <div className="text-[13px] text-bad">{at("types")}</div>}
            {types.includes("Other") && (
              <div className="mt-1 max-w-sm">
                <Field label="The other activity" error={at("other")}>
                  {(props) => <input {...props} className="field" value={other} onChange={(event) => setOther(event.target.value)} />}
                </Field>
              </div>
            )}
          </fieldset>
          <Field label="Marketing activity title" error={at("title")}>
            {(props) => <input {...props} className="field" maxLength={150} value={title} onChange={(event) => setTitle(event.target.value)} />}
          </Field>
          <Field label="Purpose" error={at("purpose")}>
            {(props) => <textarea {...props} className="field min-h-20" maxLength={2000} value={purpose} onChange={(event) => setPurpose(event.target.value)} />}
          </Field>
          <Field label="Description" error={at("description")}>
            {(props) => <textarea {...props} className="field min-h-16" maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} />}
          </Field>
          <Field label="Personnel included (optional)">
            {(props) => <input {...props} className="field" value={personnel} onChange={(event) => setPersonnel(event.target.value)} />}
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Target client or client group" error={at("targetClient")}>
              {(props) => <input {...props} className="field" value={targetClient} onChange={(event) => setTargetClient(event.target.value)} />}
            </Field>
            <Field label="Target location" error={at("targetLocation")}>
              {(props) => <input {...props} className="field" value={targetLocation} onChange={(event) => setTargetLocation(event.target.value)} />}
            </Field>
            <Field label="Number of attendees" error={at("attendees")}>
              {(props) => <input {...props} className="field" inputMode="numeric" value={attendees} onChange={(event) => setAttendees(event.target.value.replace(/\D/g, ""))} />}
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Start date" error={at("startDate")}>
              {(props) => <input {...props} type="date" className="field" value={startDate} onChange={(event) => setStartDate(event.target.value)} />}
            </Field>
            <Field label="End date" error={at("endDate")}>
              {(props) => <input {...props} type="date" className="field" min={startDate || undefined} value={endDate} onChange={(event) => setEndDate(event.target.value)} />}
            </Field>
            <Field label="Date needed (optional)" error={at("dateNeeded")}>
              {(props) => <input {...props} type="date" className="field" min={today()} value={dateNeeded} onChange={(event) => setDateNeeded(event.target.value)} />}
            </Field>
          </div>
        </Section>

        <Section n={2} title="The fund and the clients' targets">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Total fund requested (₱)" error={at("fund")}>
              {(props) => <input {...props} className="field text-right tabular-nums" inputMode="decimal" value={fund} onChange={(event) => setFund(event.target.value)} />}
            </Field>
            <div className="flex flex-col gap-1 sm:col-span-2">
              <div className="text-xs font-semibold text-slate-600">Expected return (fund × {ROI_TARGET_MULTIPLIER})</div>
              <div className="flex h-10 items-center text-lg font-semibold text-slate-900 tabular-nums">{peso(expected)}</div>
            </div>
          </div>
          <ClientPicker
            taken={clients.map((one) => one.customerId)}
            onPick={(one) => setClients((now) => [...now, { customerId: one.id, name: one.name, target: "" }])}
          />
          {clients.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th scope="col" className="px-3 py-2">Client</th>
                    <th scope="col" className="px-3 py-2">Commitment by</th>
                    <th scope="col" className="w-40 px-3 py-2 text-right">Sales target (₱)</th>
                    <th scope="col" className="w-10 px-3 py-2">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {clients.map((one) => (
                    <tr key={one.customerId}>
                      <td className="px-3 py-2 font-medium text-slate-900">{one.name}</td>
                      <td className="px-3 py-2 text-slate-600">
                        {endDate && department ? dayLabel(commitmentDate(endDate, department.commitmentMonths)) : "—"}
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          aria-label={`${one.name}'s sales target`}
                          className="field h-9 text-right tabular-nums"
                          inputMode="decimal"
                          value={one.target}
                          onChange={(event) =>
                            setClients((now) => now.map((line) => (line.customerId === one.customerId ? { ...line, target: event.target.value } : line)))
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <button
                          type="button"
                          aria-label={`Remove ${one.name}`}
                          className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          onClick={() => setClients((now) => now.filter((line) => line.customerId !== one.customerId))}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-3 py-2 text-sm">
                <span className={targetsOff ? "font-semibold text-bad" : "text-slate-600"}>
                  Targets add up to {peso(targetsTotal)} of {peso(expected)}
                </span>
                <Button small onClick={splitEvenly} disabled={!expected}>
                  Split evenly
                </Button>
              </div>
            </div>
          )}
          {at("clients") && <div className="text-[13px] text-bad">{at("clients")}</div>}
        </Section>

        <Section n={3} title="Products expected to sell (optional)">
          <Products products={products} setProducts={setProducts} nextKey={nextKey} />
          {productField && <div className="text-[13px] text-bad">{productField}</div>}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Goods expected back (%)" error={at("returnsPct")}>
              {(props) => <input {...props} className="field text-right" inputMode="decimal" value={returnsPct} onChange={(event) => setReturnsPct(event.target.value)} />}
            </Field>
            <div className="flex flex-col gap-1">
              <div className="text-xs font-semibold text-slate-600">Expected net sales</div>
              <div className="flex h-10 items-center font-semibold text-slate-900 tabular-nums">{products.length ? peso(romi.revenue) : "—"}</div>
            </div>
            <div className="flex flex-col gap-1">
              <div className="text-xs font-semibold text-slate-600">Return on the fund (sales ÷ fund)</div>
              <div className="flex h-10 items-center font-semibold text-slate-900 tabular-nums">{romi.roas === null ? "—" : `${romi.roas}×`}</div>
            </div>
          </div>
          <Field label="ROI remarks (optional)">
            {(props) => <textarea {...props} className="field min-h-16" value={roiRemarks} onChange={(event) => setRoiRemarks(event.target.value)} />}
          </Field>
        </Section>

        <Section n={4} title="What the fund is for">
          <div role="radiogroup" aria-label="What the fund is for" className="grid gap-2 sm:grid-cols-3">
            {(Object.entries(REQUEST_TYPES) as [RequestType, string][]).map(([key, label]) => (
              <label
                key={key}
                className={`flex cursor-pointer flex-col gap-0.5 rounded-xl border px-3.5 py-2.5 transition-colors ${requestType === key ? "border-brand bg-brand/5 ring-1 ring-brand" : "border-slate-200 hover:border-slate-300"}`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <input type="radio" name="requestType" className="accent-brand" checked={requestType === key} onChange={() => setRequestType(key)} />
                  {label}
                </span>
                <span className="pl-5 text-xs text-slate-500">
                  {key === "cash_advance"
                    ? "Money before the activity; liquidate with receipts after."
                    : key === "reimbursement"
                      ? "Already paid: attach the receipt and your bank details."
                      : "Paid to the organiser: attach their acknowledgement letter."}
                </span>
              </label>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={`Account name${requestType === "reimbursement" ? "" : " (optional)"}`} error={at("bankAccountName")}>
              {(props) => <input {...props} className="field" value={bankAccountName} onChange={(event) => setBankAccountName(event.target.value)} />}
            </Field>
            <Field label={`Account number${requestType === "reimbursement" ? "" : " (optional)"}`} error={at("bankAccountNumber")}>
              {(props) => <input {...props} className="field" inputMode="numeric" value={bankAccountNumber} onChange={(event) => setBankAccountNumber(event.target.value)} />}
            </Field>
            <Field label={`Bank${requestType === "reimbursement" ? "" : " (optional)"}`} error={at("bankName")}>
              {(props) => (
                <>
                  <input {...props} className="field" list="ma-banks" value={bankName} onChange={(event) => setBankName(event.target.value)} />
                  <datalist id="ma-banks">
                    {choices.bankNames.map((one) => (
                      <option key={one} value={one} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>
          </div>
          <div className="flex flex-col gap-2">
            <FilePick label="Attachments (optional)" onAdd={(file) => setFiles((now) => [...now, { kind: "request", file }])} />
            {requestType === "reimbursement" && <FilePick label="The receipt" onAdd={(file) => setFiles((now) => [...now, { kind: "receipt", file }])} />}
            {requestType === "sponsorship" && (
              <FilePick label="The acknowledgement letter" onAdd={(file) => setFiles((now) => [...now, { kind: "acknowledgement", file }])} />
            )}
            {files.length > 0 && (
              <ul className="flex flex-col gap-1 text-sm">
                {files.map((one, index) => (
                  <li key={`${one.file.name}-${index}`} className="flex items-center gap-2 text-slate-700">
                    <Paperclip size={14} aria-hidden="true" className="text-slate-400" />
                    <span className="min-w-0 truncate">{one.file.name}</span>
                    <span className="text-xs text-slate-500">({one.kind === "request" ? "attachment" : one.kind === "receipt" ? "receipt" : "acknowledgement letter"})</span>
                    <button
                      type="button"
                      className="ml-auto text-xs font-semibold text-rose-700 hover:underline"
                      onClick={() => setFiles((now) => now.filter((_, other2) => other2 !== index))}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {at("files") && <div className="text-[13px] text-bad">{at("files")}</div>}
          </div>
        </Section>

        {existing && (
          <Card className="p-4">
            <Field label="What you changed (optional)">
              {(props) => <textarea {...props} className="field min-h-16" value={note} onChange={(event) => setNote(event.target.value)} />}
            </Field>
          </Card>
        )}

        <Problem message={productField ? null : general(shown)} />
        <div className="flex justify-end gap-2 pb-6">
          <Link to={existing ? `/marketing/${existing.id}` : "/marketing"} className="inline-flex h-10 items-center rounded-[10px] px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            Cancel
          </Link>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Sending…" : existing ? "Resubmit for approval" : "Submit for approval"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col gap-3.5 p-4 sm:p-5">
      <h2 className="text-sm font-bold text-slate-900">
        {n}. {title}
      </h2>
      {children}
    </Card>
  );
}

function FilePick({ label, onAdd }: { label: string; onAdd: (file: File) => void }) {
  return (
    <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-[10px] border border-dashed border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:border-brand hover:text-brand">
      <Paperclip size={15} aria-hidden="true" />
      {label}
      <input
        type="file"
        className="sr-only"
        accept="image/*,application/pdf"
        multiple
        onChange={(event) => {
          for (const file of Array.from(event.target.files ?? [])) onAdd(file);
          event.target.value = "";
        }}
      />
    </label>
  );
}

function ClientPicker({ taken, onPick }: { taken: number[]; onPick: (one: { id: number; name: string }) => void }) {
  const [find, setFind] = useState("");
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setAsked(find.trim()), 250);
    return () => clearTimeout(timer);
  }, [find]);
  const found = useQuery({
    queryKey: ["customers", "pick", asked],
    queryFn: () => api<CustomerList>(`/api/customers?q=${encodeURIComponent(asked)}`),
    enabled: asked.length >= 2,
  });
  const rows = (found.data?.rows ?? []).filter((one) => !taken.includes(one.id)).slice(0, 8);
  return (
    <div className="relative">
      <label className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-600">Tag a client (doctor, hospital, pharmacy…)</span>
        <span className="relative">
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <input className="field pl-9" placeholder="Type a name" value={find} onChange={(event) => setFind(event.target.value)} />
        </span>
      </label>
      {asked.length >= 2 && find && (
        <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {found.isPending ? (
            <li className="px-3 py-2 text-sm text-slate-500">Looking…</li>
          ) : rows.length === 0 ? (
            <li className="px-3 py-2 text-sm text-slate-500">No client by that name.</li>
          ) : (
            rows.map((one) => (
              <li key={one.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50"
                  onClick={() => {
                    onPick({ id: one.id, name: one.name });
                    setFind("");
                  }}
                >
                  <span className="font-medium text-slate-900">{one.name}</span>
                  <span className="text-xs text-slate-500">{[one.kind, one.city].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function Products({
  products,
  setProducts,
  nextKey,
}: {
  products: ProductLine[];
  setProducts: React.Dispatch<React.SetStateAction<ProductLine[]>>;
  nextKey: React.MutableRefObject<number>;
}) {
  const catalogue = useQuery({
    queryKey: ["inventory", "medicines"],
    queryFn: () => api<Catalogue>("/api/inventory/medicines"),
    staleTime: 120_000,
  });
  const rows = catalogue.data?.rows ?? [];
  const change = (key: number, patch: Partial<ProductLine>) => setProducts((now) => now.map((one) => (one.key === key ? { ...one, ...patch } : one)));
  return (
    <div className="flex flex-col gap-2">
      <datalist id="ma-medicines">
        {rows.map((one) => (
          <option key={one.id} value={one.name} />
        ))}
      </datalist>
      {products.map((one) => (
        <div key={one.key} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_6rem_6rem_2.5rem]">
          <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
            <span className="text-xs font-semibold text-slate-600">Product</span>
            <input
              className="field"
              list="ma-medicines"
              value={one.name}
              onChange={(event) => {
                const name = event.target.value;
                const row = rows.find((medicine) => medicine.name === name);
                const price = row ? (row.prices.hospital ?? Object.values(row.prices)[0] ?? 0) : null;
                change(one.key, { name, medicineId: row?.id ?? null, ...(price !== null && !one.price ? { price: pesosText(price) } : {}) });
              }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Selling price (₱)</span>
            <input className="field text-right tabular-nums" inputMode="decimal" value={one.price} onChange={(event) => change(one.key, { price: event.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Discount %</span>
            <input className="field text-right" inputMode="decimal" value={one.discountPct} onChange={(event) => change(one.key, { discountPct: event.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Quantity</span>
            <input className="field text-right" inputMode="numeric" value={one.qty} onChange={(event) => change(one.key, { qty: event.target.value })} />
          </label>
          <button
            type="button"
            aria-label="Remove the product"
            className="grid size-10 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
            onClick={() => setProducts((now) => now.filter((line) => line.key !== one.key))}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
      <Button
        small
        className="w-fit"
        onClick={() => {
          nextKey.current += 1;
          setProducts((now) => [...now, { key: nextKey.current, medicineId: null, name: "", price: "", discountPct: "0", qty: "" }]);
        }}
      >
        <Plus size={15} aria-hidden="true" /> Add a product
      </Button>
    </div>
  );
}
