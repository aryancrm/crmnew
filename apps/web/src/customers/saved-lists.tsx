// Saved lists (PLAN 49, step 4, from ovio's list views): the customer list's filters, saved by name
// on this device and opened in one press. Kept in the browser, per person and page: no load on the
// server, and nothing to clean up there.

import { Bookmark, X } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";

type Saved = { name: string; search: string };
const keyOf = (personId: number, path: string) => `crm-saved-lists:${personId}:${path}`;
const read = (key: string): Saved[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((one) => typeof one?.name === "string" && typeof one?.search === "string") : [];
  } catch {
    return [];
  }
};

export function SavedLists({ personId }: { personId: number }) {
  const location = useLocation();
  const key = keyOf(personId, location.pathname);
  const [saved, setSaved] = useState<Saved[]>(() => read(key));
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  // The filters in view, without the page number.
  const params = new URLSearchParams(location.search);
  params.delete("page");
  const search = params.toString();
  const keep = (next: Saved[]) => {
    setSaved(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  if (!search && saved.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
      <span className="flex items-center gap-1 text-slate-500">
        <Bookmark size={13} aria-hidden="true" /> Saved lists
      </span>
      {saved.map((one) => (
        <span key={one.name} className={`flex items-center rounded-full border ${one.search === search ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
          <Link to={`?${one.search}`} className="py-0.5 pr-1 pl-2.5 font-medium">
            {one.name}
          </Link>
          <button type="button" aria-label={`Remove ${one.name}`} onClick={() => keep(saved.filter((other) => other.name !== one.name))} className="rounded-full p-1 opacity-60 hover:opacity-100">
            <X size={12} aria-hidden="true" />
          </button>
        </span>
      ))}
      {search && !saved.some((one) => one.search === search) &&
        (naming ? (
          <form
            className="flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              const clean = name.trim().slice(0, 40);
              if (!clean) return;
              keep([...saved.filter((one) => one.name !== clean), { name: clean, search }].slice(-12));
              setNaming(false);
              setName("");
            }}
          >
            <input autoFocus className="field h-7 w-44 text-[13px]" placeholder="Name this list" aria-label="Name this list" value={name} onChange={(event) => setName(event.target.value)} />
            <button type="submit" className="h-7 rounded-lg bg-slate-900 px-2.5 font-semibold text-white">Save</button>
            <button type="button" onClick={() => setNaming(false)} className="h-7 px-1.5 text-slate-500 hover:text-slate-800">Cancel</button>
          </form>
        ) : (
          <button type="button" onClick={() => setNaming(true)} className="rounded-full border border-dashed border-slate-400 px-2.5 py-0.5 font-medium text-slate-600 hover:border-slate-700 hover:text-slate-900">
            + Save these filters
          </button>
        ))}
    </div>
  );
}
