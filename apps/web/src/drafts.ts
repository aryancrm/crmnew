// Every form keeps what was typed on this device (12 Dec, the developer: "all our forms autosave a
// draft, so a lost connection or an accidental reload loses nothing"). One watcher for the whole
// app instead of code in each form: it listens to typing inside any <form> or pop-up (<dialog>),
// keeps the values in this browser's storage a moment after the typing stops, and when the same
// form opens again with those boxes empty it puts them back and says so.
//
// Nothing here talks to the server: a draft costs the API and the database nothing, however many
// people type at once. Kept per person and company, for 7 days, at most 40 forms; never passwords,
// files, one-time codes or search boxes. A form marks itself `data-no-draft` to keep its own
// (the order form keeps a fuller one with its medicine lines).

const KEEP_DAYS = 7;
const MAX_FORMS = 40;
const MAX_TEXT = 5000;
const SAVE_AFTER_MS = 600;
const RESTORE_FOR_MS = 15000;

type Value = string | boolean;
type Saved = { at: string; fields: Record<string, Value> };
type Store = Record<string, Saved>;
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const SKIP_TYPES = new Set(["password", "hidden", "file", "submit", "button", "image", "reset", "search"]);

let scope: string | null = null;
let stopWatching: (() => void) | null = null;

function storeKey(): string | null {
  return scope ? `crm:forms:${scope}` : null;
}

function readStore(): Store {
  const key = storeKey();
  if (!key) return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "{}") as Store;
    const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
    for (const [form, saved] of Object.entries(parsed)) {
      if (!saved?.at || Date.parse(saved.at) < cutoff) delete parsed[form];
    }
    return parsed;
  } catch {
    return {};
  }
}

function writeStore(store: Store): void {
  const key = storeKey();
  if (!key) return;
  const newest = Object.entries(store)
    .sort((a, b) => b[1].at.localeCompare(a[1].at))
    .slice(0, MAX_FORMS);
  try {
    if (newest.length) localStorage.setItem(key, JSON.stringify(Object.fromEntries(newest)));
    else localStorage.removeItem(key);
  } catch {
    // A full or blocked storage: the form still works, it just isn't kept.
  }
}

/** The box a field belongs to: its form, else the pop-up it sits in. */
function containerOf(element: Element): HTMLElement | null {
  const box = element.closest<HTMLElement>("form, dialog");
  if (!box || box.hasAttribute("data-no-draft")) return null;
  return box;
}

function draftable(element: Element): element is Field {
  // Marked inside its own form or pop-up (a pop-up drawn inside a marked form still keeps drafts).
  const marked = element.closest("[data-no-draft]");
  const box = element.closest("form, dialog");
  if (marked && (!box || box.contains(marked))) return false;
  if (element instanceof HTMLInputElement) {
    if (SKIP_TYPES.has(element.type)) return false;
    if (element.getAttribute("role") === "combobox") return false;
    if (/password|one-time-code|cc-/.test(element.autocomplete)) return false;
    return !element.readOnly;
  }
  if (element instanceof HTMLTextAreaElement) return !element.readOnly;
  return element instanceof HTMLSelectElement;
}

/** A form's name that stays the same each time it opens: the page and its title. */
function formKey(box: HTMLElement): string {
  const named =
    box.getAttribute("data-draft") ??
    box.getAttribute("aria-label") ??
    box.querySelector("h1, h2, h3")?.textContent?.trim() ??
    box.closest("dialog")?.querySelector("h1, h2, h3")?.textContent?.trim();
  if (named) return `${location.pathname}|${named.slice(0, 80)}`;
  const same = Array.from(document.querySelectorAll(box.tagName)).indexOf(box);
  return `${location.pathname}|${box.tagName.toLowerCase()}${same}`;
}

const stableId = (id: string) => id && !/[:«»]|^r[0-9a-z]+$/.test(id);

function labelOf(field: Field): string {
  const own = field.getAttribute("aria-label") ?? field.labels?.[0]?.textContent ?? "";
  const text = own.replace(/\s+/g, " ").trim();
  return text || (field as HTMLInputElement).placeholder?.trim() || "";
}

/** Each field's name inside its form, the same each time; a repeated one gets ~2, ~3. */
function fieldsOf(box: HTMLElement): [string, Field][] {
  const seen = new Map<string, number>();
  const out: [string, Field][] = [];
  box.querySelectorAll("input, textarea, select").forEach((element, index) => {
    if (!draftable(element)) return;
    // A pop-up inside the form keeps its own draft.
    if (element.closest("form, dialog") !== box) return;
    let base =
      element.name ||
      (stableId(element.id) ? `#${element.id}` : "") ||
      labelOf(element) ||
      `${element.tagName.toLowerCase()}${index}`;
    if (element instanceof HTMLInputElement && element.type === "radio") base = `${base}=${element.value || labelOf(element)}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    out.push([count > 1 ? `${base}~${count}` : base, element]);
  });
  return out;
}

function valueOf(field: Field): Value {
  if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) return field.checked;
  return field.value.slice(0, MAX_TEXT);
}

const blank = (value: Value) => value === "" || value === false;

function serialise(box: HTMLElement): Record<string, Value> | null {
  const fields: Record<string, Value> = {};
  let any = false;
  for (const [key, field] of fieldsOf(box)) {
    const value = valueOf(field);
    fields[key] = value;
    if (!blank(value)) any = true;
  }
  return any ? fields : null;
}

/** Sets a box the way typing would, so React sees it. */
function put(field: Field, value: Value): boolean {
  if (field.disabled) return false;
  if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) {
    if (field.checked !== value) field.click();
    return true;
  }
  if (typeof value !== "string") return false;
  if (field instanceof HTMLSelectElement && !Array.from(field.options).some((option) => option.value === value)) return false;
  const proto =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : field instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

function forget(key: string): void {
  const store = readStore();
  if (key in store) {
    delete store[key];
    writeStore(store);
  }
}

let note: HTMLDivElement | null = null;
function tell(text: string, undo: () => void, host: HTMLElement): void {
  note?.remove();
  const box = document.createElement("div");
  box.setAttribute("role", "status");
  box.className =
    "fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-[13px] text-slate-800 shadow-lg";
  const words = document.createElement("span");
  words.textContent = text;
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "font-semibold text-slate-900 underline";
  clear.textContent = "Clear them";
  clear.onclick = () => {
    undo();
    box.remove();
  };
  box.append(words, clear);
  // Inside an open pop-up, or it would sit behind the pop-up's shade.
  host.append(box);
  note = box;
  window.setTimeout(() => box.remove(), 12000);
}

/** Starts the watcher for one signed-in person in one company; again for someone else restarts it. */
export function watchFormDrafts(who: string | null): void {
  if (who === scope) return;
  stopWatching?.();
  stopWatching = null;
  scope = who;
  if (!who) return;

  const timers = new Map<HTMLElement, number>();
  const touched = new WeakMap<HTMLElement, Set<string>>();
  const typedAt = new WeakMap<HTMLElement, number>();
  const handled = new WeakSet<HTMLElement>();
  // Forms that were sent (a submit, or the server took a change): when they close or empty, their
  // draft goes.
  const sent = new Map<HTMLElement, { key: string; until: number }>();
  const restoring = new Map<HTMLElement, { key: string; fields: Record<string, Value>; done: Set<string>; before: Map<Field, Value>; until: number }>();

  function save(box: HTMLElement) {
    if (!box.isConnected) return;
    const key = formKey(box);
    const fields = serialise(box);
    const store = readStore();
    if (fields) store[key] = { at: new Date().toISOString(), fields };
    else delete store[key];
    writeStore(store);
  }

  function onType(event: Event) {
    if (!event.isTrusted || !(event.target instanceof Element) || !draftable(event.target)) return;
    const box = containerOf(event.target);
    if (!box) return;
    const own = touched.get(box) ?? new Set<string>();
    for (const [key, field] of fieldsOf(box)) if (field === event.target) own.add(key);
    touched.set(box, own);
    typedAt.set(box, Date.now());
    window.clearTimeout(timers.get(box));
    timers.set(box, window.setTimeout(() => save(box), SAVE_AFTER_MS));
  }

  function onSubmit(event: Event) {
    if (event.target instanceof HTMLElement && containerOf(event.target) === event.target)
      sent.set(event.target, { key: formKey(event.target), until: Date.now() + 30000 });
  }

  function onSent() {
    // The server took a change: an open form typed in during the last two minutes may be the one
    // that was sent (a page's own background calls don't touch forms nobody is typing in).
    const now = Date.now();
    document.querySelectorAll<HTMLElement>("form, dialog").forEach((box) => {
      if (containerOf(box) === box && now - (typedAt.get(box) ?? 0) < 120000)
        sent.set(box, { key: formKey(box), until: now + 30000 });
    });
  }

  function restore(box: HTMLElement, state: NonNullable<ReturnType<typeof restoring.get>>) {
    const own = touched.get(box);
    for (const [key, field] of fieldsOf(box)) {
      if (state.done.has(key) || own?.has(key) || !(key in state.fields)) continue;
      const value = state.fields[key] as Value;
      const now = valueOf(field);
      if (blank(value) || (!blank(now) && typeof value === "string")) {
        state.done.add(key);
        continue;
      }
      state.before.set(field, now);
      if (put(field, value)) state.done.add(key);
    }
  }

  function look() {
    const now = Date.now();
    document.querySelectorAll<HTMLElement>("form, dialog").forEach((box) => {
      if (handled.has(box) || containerOf(box) !== box) return;
      if (box instanceof HTMLDialogElement && !box.open) return;
      handled.add(box);
      const key = formKey(box);
      const saved = readStore()[key];
      if (!saved) return;
      const state = { key, fields: saved.fields, done: new Set<string>(), before: new Map<Field, Value>(), until: now + RESTORE_FOR_MS };
      restoring.set(box, state);
      // After React has drawn the form's first values.
      window.setTimeout(() => {
        restore(box, state);
        if (state.before.size)
          tell(`What you typed here before was brought back (kept ${new Date(saved.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}).`, () => {
            for (const [field, value] of state.before) if (field.isConnected) put(field, value);
            restoring.delete(box);
            forget(key);
          }, box.closest("dialog") ?? document.body);
      }, 50);
    });
    for (const [box, state] of restoring) {
      if (!box.isConnected || state.until < now) restoring.delete(box);
      else restore(box, state);
    }
    for (const [box, mark] of sent) {
      if (!box.isConnected || !serialise(box)) {
        forget(mark.key);
        sent.delete(box);
      } else if (mark.until < now) sent.delete(box);
    }
  }

  let queued = 0;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = window.setTimeout(() => {
      queued = 0;
      look();
    }, 120);
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
  // Forms that close without any other change on the page still lose their sent draft.
  const tick = window.setInterval(() => sent.size && look(), 1000);
  document.addEventListener("input", onType, true);
  document.addEventListener("change", onType, true);
  document.addEventListener("submit", onSubmit, true);
  window.addEventListener("crm:sent", onSent);
  // Leaving the page or the tab: whatever is waiting is kept now.
  const flush = () => {
    for (const [box, timer] of timers) {
      window.clearTimeout(timer);
      save(box);
    }
    timers.clear();
  };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", flush);
  look();

  stopWatching = () => {
    flush();
    observer.disconnect();
    window.clearInterval(tick);
    window.clearTimeout(queued);
    document.removeEventListener("input", onType, true);
    document.removeEventListener("change", onType, true);
    document.removeEventListener("submit", onSubmit, true);
    window.removeEventListener("crm:sent", onSent);
    window.removeEventListener("pagehide", flush);
    document.removeEventListener("visibilitychange", flush);
  };
}

/** The API calls this when the server took a change (api.ts). */
export function changeSent(): void {
  window.dispatchEvent(new Event("crm:sent"));
}
