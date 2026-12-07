// Taking access setup back safely (5 Dec): before a role, a set or a group goes, the dialog shows what
// depends on it and asks what happens to them: a role's holders moved to another role (the default)
// or their grants ended; a set taken off its roles; a group's members told what they lose. A role or a
// What goes waits in the Admin's recycle bin (Admin panel > Recycle bin), to restore or delete for good.

import type { AccessImpact } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, CircleOff, History, ShieldOff, Users } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Button, Dialog, Problem, useAction } from "../ui";

type Target =
  | { kind: "role"; code: string; label: string }
  | { kind: "set"; id: number; label: string }
  | { kind: "group"; id: number; label: string };

const FIELD =
  "h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";

function List({ icon, title, items, more }: { icon: ReactNode; title: string; items: ReactNode[]; more?: number }) {
  if (!items.length) return null;
  return (
    <section className="rounded-xl border border-slate-200">
      <h3 className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-600">
        {icon} {title}
      </h3>
      <ul className="max-h-40 divide-y divide-slate-50 overflow-y-auto text-[13px]">
        {items.map((item, n) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list, shown once
          <li key={n} className="px-3 py-1.5 text-slate-700">
            {item}
          </li>
        ))}
        {more ? <li className="px-3 py-1.5 text-xs text-slate-400">and {more} more</li> : null}
      </ul>
    </section>
  );
}

export function RemoveDialog({
  target,
  roles,
  onClose,
  onDone,
}: {
  target: Target;
  /** The roles whoever holds a retiring role can be moved to. */
  roles?: { code: string; label: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const path =
    target.kind === "role" ? `/api/access/roles/${target.code}` : target.kind === "set" ? `/api/access/sets/${target.id}` : `/api/access/groups/${target.id}`;
  const query = useQuery({ queryKey: ["access", "impact", path], queryFn: () => api<AccessImpact>(`${path}/impact`) });
  const impact = query.data;
  const others = (roles ?? []).filter((one) => target.kind !== "role" || one.code !== target.code);
  const [way, setWay] = useState<"move" | "end">("move");
  const [moveTo, setMoveTo] = useState(others[0]?.code ?? "");
  const [reason, setReason] = useState("");
  const [sure, setSure] = useState(false);

  const held = impact ? impact.holders.length + impact.groups.length : 0;
  const shown = impact?.holders.slice(0, 8) ?? [];
  const word = target.kind === "set" ? "Remove" : "Retire";
  const ready =
    impact &&
    !impact.system &&
    !impact.seats &&
    (target.kind === "role" ? !held || way === "end" || Boolean(moveTo) : target.kind === "set" ? !impact.roles.length || sure : !impact.roles.length || sure);

  async function submit() {
    const ok = await action.run(async () => {
      if (target.kind === "role")
        await api(`${path}/retire`, { body: held ? { holders: way, moveTo: way === "move" ? moveTo : null, reason: reason.trim() || null } : { reason: reason.trim() || null } });
      else if (target.kind === "set") await api(`${path}/delete`, { body: { detach: sure } });
      else await api(`${path}/retire`, { body: { confirm: sure } });
      await queries.invalidateQueries({ queryKey: ["access"] });
    });
    if (ok) onDone();
  }

  return (
    <Dialog
      title={`${word} ${target.label}?`}
      sub="It goes to the recycle bin (Admin panel): you can restore it from there."
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-3">
        {!impact ? (
          <p className="text-sm text-slate-500">{query.isError ? "Couldn't read what depends on it." : "Checking what depends on it…"}</p>
        ) : impact.system ? (
          <p className="text-sm text-slate-600">
            {target.kind === "role"
              ? "This role is always kept: the Admin's keeps sign-in security, the CEO's is the top of the company. You can change what it holds instead."
              : "This is one of the system's own: it stays. You can change what it holds instead."}
          </p>
        ) : impact.seats > 0 ? (
          <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-[13px] text-amber-900">
            <p>
              <b>{impact.seats} {impact.seats === 1 ? "seat does" : "seats do"} {target.label} work</b>
              {impact.seatHolders ? ` (${impact.seatHolders} filled)` : " (all empty)"}. A built-in role can go only when no seat does its work.
            </p>
            <p>
              Change those seats to other work, or close them, in{" "}
              <Link to="/people" className="font-semibold underline">
                Teams & people
              </Link>{" "}
              (HR's), then come back.
            </p>
          </div>
        ) : (
          <>
            {target.kind === "role" &&
              (held ? (
                <>
                  <List
                    icon={<Users className="size-3.5" />}
                    title={`${impact.holders.length} ${impact.holders.length === 1 ? "person holds" : "people hold"} it`}
                    items={shown.map((one) => (
                      <>
                        {one.name} <span className="text-slate-400">· over {one.scope}</span>
                      </>
                    ))}
                    more={impact.holders.length - shown.length}
                  />
                  <List
                    icon={<Users className="size-3.5" />}
                    title="Groups holding it"
                    items={impact.groups.map((one) => (
                      <>
                        {one.label} <span className="text-slate-400">· {one.members} members</span>
                      </>
                    ))}
                  />
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-1 text-[13px] font-semibold text-slate-800">What happens to them?</legend>
                    <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${way === "move" ? "border-brand bg-brand-tint" : "border-slate-200"}`}>
                      <input type="radio" name="way" checked={way === "move"} onChange={() => setWay("move")} className="mt-1" />
                      <span className="flex-1">
                        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
                          <ArrowRightLeft className="size-3.5" /> Move them to another role
                        </span>
                        <span className="text-xs text-slate-500">Same part of the company; nobody loses access by surprise.</span>
                        {way === "move" && (
                          <select value={moveTo} onChange={(event) => setMoveTo(event.target.value)} className={`${FIELD} mt-2`} aria-label="Move them to">
                            {others.map((one) => (
                              <option key={one.code} value={one.code}>
                                {one.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </span>
                    </label>
                    <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${way === "end" ? "border-rose-300 bg-rose-50" : "border-slate-200"}`}>
                      <input type="radio" name="way" checked={way === "end"} onChange={() => setWay("end")} className="mt-1" />
                      <span>
                        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
                          <CircleOff className="size-3.5" /> End their grants
                        </span>
                        <span className="text-xs text-slate-500">They keep only their seat's role. Restoring the role from the bin won't give it back to them.</span>
                      </span>
                    </label>
                  </fieldset>
                </>
              ) : (
                <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-[13px] text-slate-600">Nobody holds it: nothing else changes.</p>
              ))}
            {target.kind === "role" && (impact.policies.length > 0 || impact.pairs.length > 0) && (
              <ul className="flex flex-col gap-1 text-xs text-slate-500">
                {impact.policies.length > 0 && (
                  <li className="flex items-center gap-1.5">
                    <ShieldOff className="size-3.5" /> {impact.policies.length} {impact.policies.length === 1 ? "policy refusing it is" : "policies refusing it are"} switched off.
                  </li>
                )}
                {impact.pairs.length > 0 && (
                  <li className="flex items-center gap-1.5">
                    <History className="size-3.5" /> Kept apart from {impact.pairs.join(", ")}: kept, for when it's restored.
                  </li>
                )}
              </ul>
            )}
            {target.kind === "role" && (
              <label className="flex flex-col gap-1 text-[13px] font-medium text-slate-700">
                Why (optional)
                <input value={reason} onChange={(event) => setReason(event.target.value)} className={FIELD} placeholder="Trial over" maxLength={300} />
              </label>
            )}

            {target.kind === "set" &&
              (impact.roles.length ? (
                <>
                  <List icon={<Users className="size-3.5" />} title={`${impact.roles.length} ${impact.roles.length === 1 ? "role uses" : "roles use"} it`} items={impact.roles.map((one) => one.label)} />
                  <label className="flex items-start gap-2 text-[13px] text-slate-700">
                    <input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} className="mt-0.5" />
                    Take it off these roles. Their people lose what only this set gave them.
                  </label>
                </>
              ) : (
                <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-[13px] text-slate-600">No role uses it: nobody's access changes.</p>
              ))}

            {target.kind === "group" &&
              (impact.roles.length ? (
                <>
                  <List icon={<Users className="size-3.5" />} title="Roles it gives" items={impact.roles.map((one) => one.label)} />
                  <List
                    icon={<Users className="size-3.5" />}
                    title={`${impact.holders.length} members`}
                    items={impact.holders.slice(0, 8).map((one) => one.name)}
                    more={Math.max(0, impact.holders.length - 8)}
                  />
                  <label className="flex items-start gap-2 text-[13px] text-slate-700">
                    <input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} className="mt-0.5" />
                    {impact.holders.length
                      ? "Its members lose these roles while it's retired. Restoring brings everything back."
                      : "It gives these roles to nobody now. Restoring brings them back."}
                  </label>
                </>
              ) : (
                <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-[13px] text-slate-600">It gives no roles: nobody's access changes.</p>
              ))}
          </>
        )}
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!ready || action.busy}
            className="inline-flex h-10 items-center rounded-[10px] bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {action.busy ? "Working…" : `${word} ${target.kind === "role" ? "the role" : target.kind === "set" ? "the set" : "the group"}`}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
