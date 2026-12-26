// Start fresh (docs/PLAN.md 53, Aryan, 24 Dec 2026): the practice people, orders and stock deleted once,
// before the real company comes in. What goes and what stays is counted live; the Admin picks who
// stays, types the company's name and their own password. Offered once, then this page says it is done.

import type { FreshStart } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { FIELD } from "../org/dialogs";
import { Button, CARD, Label, PageHead, PageState, Problem, useAction } from "../ui";
import { PasswordInput } from "../components/password-input";

export function StartFreshPage() {
  const query = useQuery({ queryKey: ["admin", "fresh-start"], queryFn: () => api<FreshStart>("/api/admin/fresh-start") });
  const [removed, setRemoved] = useState<number | null>(null);
  if (!query.data) return <PageState query={query} what="what would go" />;
  if (removed !== null || !query.data.offered)
    return (
      <>
        <PageHead title="Start fresh" sub={removed !== null ? `Done. ${removed} people were removed, with the practice orders and stock.` : "Nothing to do here: this company was started fresh already."} />
        <Link to="/admin/company" className="font-medium text-brand hover:underline">
          Open the Company chart and add your people
        </Link>
      </>
    );
  return <Form data={query.data} done={setRemoved} />;
}

function Counts({ title, lines }: { title: string; lines: { label: string; count: number }[] }) {
  return (
    <section className={`${CARD} p-4`}>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <dl className="text-sm">
        {lines.map((one) => (
          <div key={one.label} className="flex justify-between gap-3 border-t border-border py-1.5">
            <dt>{one.label}</dt>
            <dd className="font-medium tabular-nums">{one.count.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Form({ data, done }: { data: FreshStart; done: (removed: number) => void }) {
  const queries = useQueryClient();
  const action = useAction();
  // Ticked to begin with: the Admin, the CEO, and the people Aryan named (the offer's seats).
  const desk = data.people.find((one) => one.named && one.role === "online");
  const [keep, setKeep] = useState<Set<number>>(
    () => new Set(data.people.filter((one) => one.me || one.role === "ceo" || one.role === "admin" || one.named).map((one) => one.id)),
  );
  const [leadsTo, setLeadsTo] = useState(desk ? String(desk.id) : "");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [q, setQ] = useState("");
  const staying = data.people.filter((one) => keep.has(one.id));
  const open = data.people.reduce((sum, one) => sum + one.openLeads, 0);
  const words = q.trim().toLowerCase();
  const shown = data.people.filter((one) => !words || [one.name, one.email, one.seat, one.login].some((part) => part?.toLowerCase().includes(words)));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const answer = await api<{ removed: number }>("/api/admin/fresh-start", { body: { keep: [...keep], leadsTo: leadsTo ? Number(leadsTo) : null, name, password } });
      done(answer.removed);
      await queries.invalidateQueries();
    });
  };
  return (
    <>
      <PageHead title="Start fresh" sub={`Deletes ${data.company}'s practice data once, before the real people come in. This can't be undone.`} />
      <form onSubmit={submit} data-no-draft className="flex flex-col gap-4">
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Counts title="Deleted" lines={[{ label: "People", count: data.people.length - staying.length }, ...data.goes]} />
          <Counts title="Kept" lines={[{ label: "People", count: staying.length }, ...data.stays]} />
        </div>
        <section className={`${CARD} p-4`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">Who stays</h2>
            <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Find a person" aria-label="Find a person" className={`${FIELD} !w-56`} />
          </div>
          <ul className="grid max-h-80 gap-x-6 overflow-y-auto text-sm sm:grid-cols-2">
            {shown.map((one) => (
              <li key={one.id} className="border-t border-border">
                <label className="flex items-start gap-2.5 py-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4"
                    checked={keep.has(one.id)}
                    disabled={one.me}
                    onChange={() => {
                      const next = new Set(keep);
                      if (!next.delete(one.id)) next.add(one.id);
                      setKeep(next);
                      if (!next.has(Number(leadsTo))) setLeadsTo("");
                    }}
                  />
                  <span>
                    <span className="font-medium">{one.name}</span>
                    {one.me && <span className="text-muted-foreground"> (you)</span>}
                    <span className="block text-xs text-muted-foreground">
                      {[one.seat, one.login ?? one.email, one.openLeads ? `${one.openLeads} open leads` : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
        <section className={`${CARD} flex flex-col gap-3 p-4`}>
          <div className="grid gap-3 lg:grid-cols-3">
            <Label text={open ? "Who takes the open leads of those who go" : "Who takes the open leads"} error={action.at("leadsTo")}>
              <select value={leadsTo} onChange={(event) => setLeadsTo(event.target.value)} className={FIELD}>
                <option value="">Pick a person who stays</option>
                {staying.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </select>
            </Label>
            <Label text={`Type "${data.company}"`} error={action.at("name")}>
              <input value={name} onChange={(event) => setName(event.target.value)} className={FIELD} required autoComplete="off" />
            </Label>
            <Label text="Your own password" error={action.at("password")}>
              <PasswordInput fillInDev={setPassword} value={password} onChange={(event) => setPassword(event.target.value)} className={FIELD} required autoComplete="current-password" />
            </Label>
          </div>
          <Problem message={action.general(["leadsTo", "name", "password"])} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-3xl text-sm text-muted-foreground">
              <b className="font-semibold text-foreground">Staying: {staying.map((one) => one.name).join(", ")}.</b> Everyone else ({data.people.length - staying.length}) goes. The website keeps showing today's stock for each medicine until Inventory receives the real stock.
            </p>
            <Button type="submit" variant="danger" disabled={action.busy || name.trim().toLowerCase() !== data.company.toLowerCase() || !password}>
              {action.busy ? "Deleting…" : "Delete and start fresh"}
            </Button>
          </div>
        </section>
      </form>
    </>
  );
}
