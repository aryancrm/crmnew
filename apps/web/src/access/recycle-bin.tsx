// The Admin's recycle bin (5 Dec 2026): what the Admin removed (custom roles, permission sets, groups,
// policies, pairs of roles kept apart) waits here. Restore puts one or many back; deleting for good,
// one or many, asks the Admin's password again and a typed confirmation: the exact name for one, the
// number for several.

import type { RecycleBin, RecycleBinResult } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers, ListFilter, RotateCcw, Search, ShieldCheck, ShieldOff, Split, Trash2, Users } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../api";
import { Choice, Dropdown } from "../popover";
import { Button, Dialog, PageHead, PageState, Problem, useAction } from "../ui";
import { PasswordInput } from "../components/password-input";

type Item = RecycleBin["items"][number];
const KIND_ICON = { role: ShieldCheck, set: Layers, group: Users, policy: ShieldOff, pair: Split } as const;
const KINDS = [
  ["all", "Everything"],
  ["role", "Roles"],
  ["set", "Permission sets"],
  ["group", "Groups"],
  ["policy", "Policies"],
  ["pair", "Roles kept apart"],
] as const;
const FIELD =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";
const when = (at: string) =>
  new Date(at).toLocaleString("en-PH", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

export function RecycleBinPage() {
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ["access", "recycle-bin"], queryFn: () => api<RecycleBin>("/api/admin/recycle-bin") });
  const action = useAction();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("all");
  const [find, setFind] = useState("");
  const [purging, setPurging] = useState<Item[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the recycle bin" />;

  const words = find.trim().toLowerCase();
  const list = data.items.filter((one) => (kind === "all" || one.kind === kind) && (!words || `${one.label} ${one.kindLabel}`.toLowerCase().includes(words)));
  const chosen = data.items.filter((one) => picked.has(one.id));
  const allShown = list.length > 0 && list.every((one) => picked.has(one.id));
  const toggle = (id: number) => setPicked((now) => {
    const next = new Set(now);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const report = (result: RecycleBinResult, verb: string) =>
    setNotice(
      [
        result.done ? `${result.done} ${verb}.` : "",
        ...result.failed.map((one) => `${one.label}: ${one.message}`),
      ]
        .filter(Boolean)
        .join(" "),
    );
  const restore = (items: Item[]) =>
    action.run(async () => {
      const result = await api<RecycleBinResult>("/api/admin/recycle-bin/restore", { body: { ids: items.map((one) => one.id) } });
      report(result, "restored");
      setPicked(new Set());
      await queries.invalidateQueries({ queryKey: ["access"] });
    });

  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Recycle bin"
        sub="What you removed from roles, permission sets, groups and policies waits here. Restore puts it back; deleting for good asks your password."
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-56 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={find} onChange={(event) => setFind(event.target.value)} placeholder="Find by name" aria-label="Find by name" className={`${FIELD} h-9 pl-9`} />
        </label>
        <Dropdown icon={<ListFilter />} label="Show" value={KINDS.find(([key]) => key === kind)?.[1]} width="w-60">
          {(close) =>
            KINDS.map(([key, label]) => (
              <Choice
                key={key}
                picked={kind === key}
                aside={key === "all" ? data.items.length : data.items.filter((one) => one.kind === key).length}
                onPick={() => {
                  setKind(key);
                  close();
                }}
              >
                {label}
              </Choice>
            ))
          }
        </Dropdown>
      </div>
      <Problem message={action.problem?.message} />
      {notice && (
        <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] text-slate-700">
          {notice}
        </p>
      )}

      {chosen.length > 0 && (
        <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/30 bg-brand-tint px-4 py-2.5">
          <span className="text-sm font-semibold text-brand-dark">{chosen.length} picked</span>
          <span className="flex gap-2">
            <Button small onClick={() => setPicked(new Set())}>
              Clear
            </Button>
            <Button small className="border border-slate-200 bg-white" disabled={action.busy} onClick={() => void restore(chosen)}>
              <RotateCcw size={14} aria-hidden="true" /> Restore {chosen.length}
            </Button>
            <button
              type="button"
              onClick={() => setPurging(chosen)}
              className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-rose-600 px-2.5 text-[13px] font-semibold text-white hover:bg-rose-700"
            >
              <Trash2 size={14} aria-hidden="true" /> Delete {chosen.length} for good
            </button>
          </span>
        </div>
      )}

      <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        {data.items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
            <Trash2 className="size-8 text-slate-300" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-700">The recycle bin is empty</p>
            <p className="max-w-sm text-[13px] text-slate-500">What you remove from roles, permission sets, groups and policies comes here first.</p>
          </div>
        ) : (
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allShown}
                    onChange={() =>
                      setPicked((now) => {
                        const next = new Set(now);
                        for (const one of list) if (allShown) next.delete(one.id);
                        else next.add(one.id);
                        return next;
                      })
                    }
                    aria-label="Pick all shown"
                  />
                </th>
                <th className="px-3 py-3">Name</th>
                <th className="px-3 py-3">What</th>
                <th className="px-3 py-3">Removed</th>
                <th className="px-3 py-3">Restoring</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((one) => {
                const Icon = KIND_ICON[one.kind];
                return (
                  <tr key={one.id} className={`group ${picked.has(one.id) ? "bg-brand-tint/50" : "hover:bg-slate-50/60"}`}>
                    <td className="px-4 py-3">
                      <input type="checkbox" checked={picked.has(one.id)} onChange={() => toggle(one.id)} aria-label={`Pick ${one.label}`} />
                    </td>
                    <td className="px-3 py-3 font-semibold text-slate-900">{one.label}</td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        <Icon size={14} aria-hidden="true" className="text-slate-400" /> {one.kindLabel}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      {when(one.removedAt)}
                      {one.removedBy && <span className="block text-slate-400">by {one.removedBy}</span>}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">{one.note}</td>
                    <td className="pr-3">
                      <div className="flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          onClick={() => void restore([one])}
                          disabled={action.busy}
                          title="Restore"
                          aria-label={`Restore ${one.label}`}
                          className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-brand-dark"
                        >
                          <RotateCcw size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPurging([one])}
                          title="Delete for good"
                          aria-label={`Delete ${one.label} for good`}
                          className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!list.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Nothing matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {purging && (
        <PurgeDialog
          items={purging}
          onClose={() => setPurging(null)}
          onDone={(result) => {
            report(result, "deleted for good");
            setPurging(null);
            setPicked(new Set());
          }}
        />
      )}
    </div>
  );
}

/** Deleting for good: the Admin's password, and the name (one) or the number (several) typed. */
function PurgeDialog({ items, onClose, onDone }: { items: Item[]; onClose: () => void; onDone: (result: RecycleBinResult) => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const one = items.length === 1 ? items[0] : null;
  const word = one ? one.label : String(items.length);
  const norm = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
  const matches = norm(typed) === norm(word);
  async function submit(event: FormEvent) {
    event.preventDefault();
    let result: RecycleBinResult | null = null;
    await action.run(async () => {
      result = await api<RecycleBinResult>("/api/admin/recycle-bin/purge", { body: { ids: items.map((item) => item.id), password, confirm: typed } });
      await queries.invalidateQueries({ queryKey: ["access"] });
    });
    if (result) onDone(result);
  }
  return (
    <Dialog
      title={one ? `Delete ${one.label} for good?` : `Delete ${items.length} things for good?`}
      sub="This can't be undone. What past records point to stays in the history, but can't be restored."
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        {!one && (
          <ul className="max-h-36 divide-y divide-slate-50 overflow-y-auto rounded-xl border border-slate-200 text-[13px]">
            {items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 px-3 py-1.5">
                <span className="truncate text-slate-800">{item.label}</span>
                <span className="shrink-0 text-xs text-slate-400">{item.kindLabel}</span>
              </li>
            ))}
          </ul>
        )}
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-slate-700">
          Your password
          <PasswordInput fillInDev={setPassword}
           
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={FIELD}
            aria-invalid={action.at("password") ? true : undefined}
          />
          {action.at("password") && <span className="text-xs text-rose-600">{action.at("password")}</span>}
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-slate-700">
          <span>
            {one ? "Type its name to confirm: " : "Type how many to confirm: "}
            <b className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-900 select-all">{word}</b>
          </span>
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className={FIELD}
            autoComplete="off"
            spellCheck={false}
            inputMode={one ? undefined : "numeric"}
          />
          {action.at("confirm") && <span className="text-xs text-rose-600">{action.at("confirm")}</span>}
        </label>
        <Problem message={action.general(["password", "confirm"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <button
            type="submit"
            disabled={!password || !matches || action.busy}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            <Trash2 size={15} aria-hidden="true" /> {action.busy ? "Deleting…" : "Delete for good"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
