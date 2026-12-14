// Promos & bundles (12 Dec, the developer: "In finance we should be a promos and bundles in there
// where it will be assigned to each divisions. Like in ovio"). Finance sets each promo and bundle
// for the Divisions it is for (none ticked: every Division); a seller's order form offers only its
// own Division's. Promos: % off, ₱ off each piece, a special price, or Buy X Take Y (the only free
// goods now: the order form's "+ Free" is gone). Bundles: a set of medicines at one price.
// Nothing is deleted: a promo or bundle is ended, and stays in the list.

import type { Catalogue, PromoBoard } from "@2mg/api/types";
import { PROMO_KINDS, promoWords, type PromoKind } from "@2mg/api/promo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { api } from "../api";
import {
  Button,
  CARD,
  Dialog,
  Field,
  INPUT,
  PageHead,
  PageState,
  Problem,
  peso,
  Tabs,
  useAction,
} from "../ui";

type Tab = "promos" | "bundles";

const STATE_WORDS = {
  now: "Running",
  later: "Starts later",
  ended: "Ended",
} as const;

function divisionWords(divisions: string[]) {
  return divisions.length ? divisions.join(", ") : "Every Division";
}

function dates(startsOn: string, endsOn: string | null) {
  return endsOn ? `${startsOn} to ${endsOn}` : `From ${startsOn}, until ended`;
}

/** Pesos typed ("12.50") as whole centavos, or null when not a number. */
function centavos(text: string): number | null {
  const n = Number(text);
  return text.trim() !== "" && Number.isFinite(n) && n >= 0
    ? Math.round(n * 100)
    : null;
}

export function PromosPage() {
  const [tab, setTab] = useState<Tab>("promos");
  const [adding, setAdding] = useState<Tab | null>(null);
  const board = useQuery({
    queryKey: ["promos"],
    queryFn: () => api<PromoBoard>("/api/promos"),
  });
  const qc = useQueryClient();
  const ending = useAction();

  if (!board.data) return <PageState query={board} what="promos and bundles" />;
  const b = board.data;

  function end(what: "promos" | "bundles", id: number) {
    void ending.run(async () => {
      await api(`/api/${what}/${id}/end`, {
        method: "POST",
        body: {},
      });
      await qc.invalidateQueries({ queryKey: ["promos"] });
      await qc.invalidateQueries({ queryKey: ["inventory"] });
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Promos & bundles"
        sub="Each one is for the Divisions picked. A seller's order form offers only their own Division's."
        actions={
          b.can.edit ? (
            <Button variant="primary" onClick={() => setAdding(tab)}>
              {tab === "promos" ? "New promo" : "New bundle"}
            </Button>
          ) : undefined
        }
      />
      <Tabs
        tabs={[
          {
            key: "promos",
            label: "Promos",
            count: b.promos.filter((p) => p.state !== "ended").length,
          },
          {
            key: "bundles",
            label: "Bundles",
            count: b.bundles.filter((x) => x.state !== "ended").length,
          },
        ]}
        value={tab}
        onChange={setTab}
      />
      <Problem message={ending.problem?.message} />

      {tab === "promos" ? (
        <div className={`${CARD} overflow-x-auto`}>
          {b.promos.length === 0 ? (
            <p className="p-4 text-ink-2">No promos yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-ink-2">
                <tr>
                  <th className="p-2">Promo</th>
                  <th className="p-2">Medicine</th>
                  <th className="p-2">For</th>
                  <th className="p-2">Divisions</th>
                  <th className="p-2">Dates</th>
                  <th className="p-2">State</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {b.promos.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="p-2">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-ink-2">{promoWords(p)}</div>
                    </td>
                    <td className="p-2">{p.medicine}</td>
                    <td className="p-2">{p.buyerLabel}</td>
                    <td className="p-2">{divisionWords(p.divisions)}</td>
                    <td className="p-2 whitespace-nowrap">
                      {dates(p.startsOn, p.endsOn)}
                    </td>
                    <td className="p-2">{STATE_WORDS[p.state]}</td>
                    <td className="p-2 text-right">
                      {b.can.edit && p.state !== "ended" && (
                        <Button
                          small
                          disabled={ending.busy}
                          onClick={() => end("promos", p.id)}
                        >
                          End
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className={`${CARD} overflow-x-auto`}>
          {b.bundles.length === 0 ? (
            <p className="p-4 text-ink-2">No bundles yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-ink-2">
                <tr>
                  <th className="p-2">Bundle</th>
                  <th className="p-2">What is in one set</th>
                  <th className="p-2 text-right">Set price</th>
                  <th className="p-2">Divisions</th>
                  <th className="p-2">Dates</th>
                  <th className="p-2">State</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {b.bundles.map((x) => (
                  <tr key={x.id} className="border-t border-line">
                    <td className="p-2">
                      <div className="font-medium">{x.name}</div>
                      {x.note && <div className="text-ink-2">{x.note}</div>}
                    </td>
                    <td className="p-2">
                      {x.items
                        .map((i) => `${i.qty} × ${i.medicine}`)
                        .join(", ")}
                    </td>
                    <td className="p-2 text-right whitespace-nowrap">
                      {peso(x.price)}
                    </td>
                    <td className="p-2">{divisionWords(x.divisions)}</td>
                    <td className="p-2 whitespace-nowrap">
                      {dates(x.startsOn, x.endsOn)}
                    </td>
                    <td className="p-2">{STATE_WORDS[x.state]}</td>
                    <td className="p-2 text-right">
                      {b.can.edit && x.state !== "ended" && (
                        <Button
                          small
                          disabled={ending.busy}
                          onClick={() => end("bundles", x.id)}
                        >
                          End
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {adding === "promos" && (
        <NewPromo board={b} onClose={() => setAdding(null)} />
      )}
      {adding === "bundles" && (
        <NewBundle board={b} onClose={() => setAdding(null)} />
      )}
    </div>
  );
}

function useMedicines() {
  return useQuery({
    queryKey: ["inventory", "catalogue"],
    queryFn: () => api<Catalogue>("/api/inventory/medicines"),
  });
}

function DivisionPicks({
  all,
  picked,
  onChange,
}: {
  all: string[];
  picked: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm font-medium">Divisions</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {all.map((d) => (
          <label key={d} className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={picked.includes(d)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...picked, d]
                    : picked.filter((x) => x !== d),
                )
              }
            />
            {d}
          </label>
        ))}
      </div>
      <span className="text-xs text-ink-2">None ticked: every Division.</span>
    </fieldset>
  );
}

function NewPromo({
  board,
  onClose,
}: {
  board: PromoBoard;
  onClose: () => void;
}) {
  const meds = useMedicines();
  const qc = useQueryClient();
  const act = useAction();
  const [medicineIds, setMedicineIds] = useState<number[]>([]);
  const [find, setFind] = useState("");
  const [kind, setKind] = useState<PromoKind>("percent");
  const [value, setValue] = useState("");
  const [buy, setBuy] = useState("10");
  const [take, setTake] = useState("1");
  const [buyerKind, setBuyerKind] = useState("");
  const [divisions, setDivisions] = useState<string[]>([]);
  const [startsOn, setStartsOn] = useState(board.today);
  const [endsOn, setEndsOn] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");

  const rows = meds.data?.rows ?? [];
  const shown = rows
    .filter(
      (r) =>
        !medicineIds.includes(r.id) &&
        r.name.toLowerCase().includes(find.trim().toLowerCase()),
    )
    .slice(0, 8);

  function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(value);
    void act
      .run(async () => {
        await api("/api/promos", {
          method: "POST",
          body: {
            medicineIds,
            kind,
            buyerKind: buyerKind || null,
            buy: kind === "free_goods" ? Number(buy) : 1,
            take: kind === "free_goods" ? Number(take) : 0,
            price: kind === "special_price" ? centavos(value) : null,
            percentBp:
              kind === "percent" && value.trim() !== ""
                ? Math.round(n * 100)
                : null,
            amountOff: kind === "amount_off" ? centavos(value) : null,
            divisions,
            name: name.trim() || null,
            note: note.trim() || null,
            startsOn,
            endsOn: endsOn || null,
          },
        });
        await qc.invalidateQueries({ queryKey: ["promos"] });
        await qc.invalidateQueries({ queryKey: ["inventory"] });
      })
      .then((ok) => ok && onClose());
  }

  return (
    <Dialog title="New promo" onClose={onClose} busy={act.busy} wide>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Medicines" error={act.at("medicineIds")}>
          {(field) => (
            <>
              <div className="flex flex-col gap-2">
                {medicineIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {medicineIds.map((id) => (
                      <button
                        key={id}
                        type="button"
                        className="rounded border border-line px-2 py-0.5 text-sm"
                        onClick={() =>
                          setMedicineIds(medicineIds.filter((x) => x !== id))
                        }
                        aria-label={`Remove ${rows.find((r) => r.id === id)?.name ?? "medicine"}`}
                      >
                        {rows.find((r) => r.id === id)?.name ?? id} ×
                      </button>
                    ))}
                  </div>
                )}
                <input
                  {...field}
                  className={INPUT}
                  placeholder="Find a medicine"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                />
                {find.trim() !== "" && (
                  <div className="flex flex-col rounded border border-line">
                    {shown.length === 0 && (
                      <span className="p-2 text-sm text-ink-2">
                        No medicine by that name.
                      </span>
                    )}
                    {shown.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className="border-b border-line p-2 text-left text-sm last:border-b-0 hover:bg-surface-2"
                        onClick={() => {
                          setMedicineIds([...medicineIds, r.id]);
                          setFind("");
                        }}
                      >
                        {r.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Kind of promo" error={act.at("kind")}>
            {(field) => (
              <>
                <select
                  {...field}
                  className={INPUT}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as PromoKind)}
                >
                  {PROMO_KINDS.map((k) => (
                    <option key={k.key} value={k.key}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </>
            )}
          </Field>
          {kind === "free_goods" ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Buy" error={act.at("buy")}>
                {(field) => (
                  <>
                    <input
                      {...field}
                      className={INPUT}
                      type="number"
                      min={1}
                      value={buy}
                      onChange={(e) => setBuy(e.target.value)}
                    />
                  </>
                )}
              </Field>
              <Field label="Take free" error={act.at("take")}>
                {(field) => (
                  <>
                    <input
                      {...field}
                      className={INPUT}
                      type="number"
                      min={1}
                      value={take}
                      onChange={(e) => setTake(e.target.value)}
                    />
                  </>
                )}
              </Field>
            </div>
          ) : (
            <Field
              label={
                kind === "percent"
                  ? "Percent off"
                  : kind === "amount_off"
                    ? "₱ off each piece"
                    : "Price each piece (₱)"
              }
              error={act.at(
                kind === "percent"
                  ? "percentBp"
                  : kind === "amount_off"
                    ? "amountOff"
                    : "price",
              )}
            >
              {(field) => (
                <>
                  <input
                    {...field}
                    className={INPUT}
                    inputMode="decimal"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  />
                </>
              )}
            </Field>
          )}
        </div>

        <Field label="For which customers" error={act.at("buyerKind")}>
          {(field) => (
            <>
              <select
                {...field}
                className={INPUT}
                value={buyerKind}
                onChange={(e) => setBuyerKind(e.target.value)}
              >
                <option value="">Every customer</option>
                {(meds.data?.buyerTypes ?? []).map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
                {/* A website's orders take only a promo made for them, and no other order takes it. */}
                <option value="website">Website orders (shown on the website)</option>
              </select>
            </>
          )}
        </Field>

        <DivisionPicks
          all={board.divisions}
          picked={divisions}
          onChange={setDivisions}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Starts" error={act.at("startsOn")}>
            {(field) => (
              <>
                <input
                  {...field}
                  className={INPUT}
                  type="date"
                  value={startsOn}
                  onChange={(e) => setStartsOn(e.target.value)}
                />
              </>
            )}
          </Field>
          <Field label="Ends (empty: until ended)" error={act.at("endsOn")}>
            {(field) => (
              <>
                <input
                  {...field}
                  className={INPUT}
                  type="date"
                  value={endsOn}
                  onChange={(e) => setEndsOn(e.target.value)}
                />
              </>
            )}
          </Field>
        </div>
        <Field label="Name (empty: says what it gives)" error={act.at("name")}>
          {(field) => (
            <>
              <input
                {...field}
                className={INPUT}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </>
          )}
        </Field>
        <Field label="Note" error={act.at("note")}>
          {(field) => (
            <>
              <input
                {...field}
                className={INPUT}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </>
          )}
        </Field>

        <Problem
          message={act.general([
            "medicineIds",
            "kind",
            "buy",
            "take",
            "price",
            "percentBp",
            "amountOff",
            "buyerKind",
            "startsOn",
            "endsOn",
            "name",
            "note",
          ])}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={act.busy || medicineIds.length === 0}
          >
            Save promo
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function NewBundle({
  board,
  onClose,
}: {
  board: PromoBoard;
  onClose: () => void;
}) {
  const meds = useMedicines();
  const qc = useQueryClient();
  const act = useAction();
  const [name, setName] = useState("");
  const [items, setItems] = useState<{ medicineId: number; qty: string }[]>([]);
  const [find, setFind] = useState("");
  const [price, setPrice] = useState("");
  const [divisions, setDivisions] = useState<string[]>([]);
  const [startsOn, setStartsOn] = useState(board.today);
  const [endsOn, setEndsOn] = useState("");
  const [note, setNote] = useState("");

  const rows = meds.data?.rows ?? [];
  const shown = rows
    .filter(
      (r) =>
        !items.some((i) => i.medicineId === r.id) &&
        r.name.toLowerCase().includes(find.trim().toLowerCase()),
    )
    .slice(0, 8);

  function submit(e: FormEvent) {
    e.preventDefault();
    void act
      .run(async () => {
        await api("/api/bundles", {
          method: "POST",
          body: {
            name: name.trim(),
            items: items.map((i) => ({
              medicineId: i.medicineId,
              qty: Number(i.qty),
            })),
            price: centavos(price),
            divisions,
            note: note.trim() || null,
            startsOn,
            endsOn: endsOn || null,
          },
        });
        await qc.invalidateQueries({ queryKey: ["promos"] });
        await qc.invalidateQueries({ queryKey: ["inventory"] });
      })
      .then((ok) => ok && onClose());
  }

  return (
    <Dialog
      title="New bundle"
      sub="Two or more medicines sold together at one price."
      onClose={onClose}
      busy={act.busy}
      wide
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Name" error={act.at("name")}>
          {(field) => (
            <>
              <input
                {...field}
                className={INPUT}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Starter set"
              />
            </>
          )}
        </Field>

        <Field label="What is in one set" error={act.at("items")}>
          {(field) => (
            <>
              <div className="flex flex-col gap-2">
                {items.map((i, at) => (
                  <div key={i.medicineId} className="flex items-center gap-2">
                    <span className="flex-1 text-sm">
                      {rows.find((r) => r.id === i.medicineId)?.name ??
                        i.medicineId}
                    </span>
                    <input
                      className={`${INPUT} w-20`}
                      type="number"
                      min={1}
                      aria-label="How many in one set"
                      value={i.qty}
                      onChange={(e) =>
                        setItems(
                          items.map((x, j) =>
                            j === at ? { ...x, qty: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      small
                      aria-label="Remove"
                      onClick={() => setItems(items.filter((_, j) => j !== at))}
                    >
                      ×
                    </Button>
                  </div>
                ))}
                <input
                  {...field}
                  className={INPUT}
                  placeholder="Find a medicine to add"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                />
                {find.trim() !== "" && (
                  <div className="flex flex-col rounded border border-line">
                    {shown.length === 0 && (
                      <span className="p-2 text-sm text-ink-2">
                        No medicine by that name.
                      </span>
                    )}
                    {shown.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className="border-b border-line p-2 text-left text-sm last:border-b-0 hover:bg-surface-2"
                        onClick={() => {
                          setItems([...items, { medicineId: r.id, qty: "1" }]);
                          setFind("");
                        }}
                      >
                        {r.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </Field>

        <Field label="Price for one set (₱)" error={act.at("price")}>
          {(field) => (
            <>
              <input
                {...field}
                className={INPUT}
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </>
          )}
        </Field>

        <DivisionPicks
          all={board.divisions}
          picked={divisions}
          onChange={setDivisions}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Starts" error={act.at("startsOn")}>
            {(field) => (
              <>
                <input
                  {...field}
                  className={INPUT}
                  type="date"
                  value={startsOn}
                  onChange={(e) => setStartsOn(e.target.value)}
                />
              </>
            )}
          </Field>
          <Field label="Ends (empty: until ended)" error={act.at("endsOn")}>
            {(field) => (
              <>
                <input
                  {...field}
                  className={INPUT}
                  type="date"
                  value={endsOn}
                  onChange={(e) => setEndsOn(e.target.value)}
                />
              </>
            )}
          </Field>
        </div>
        <Field label="Note" error={act.at("note")}>
          {(field) => (
            <>
              <input
                {...field}
                className={INPUT}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </>
          )}
        </Field>

        <Problem
          message={act.general([
            "name",
            "items",
            "price",
            "startsOn",
            "endsOn",
            "note",
          ])}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={act.busy || items.length < 2 || !name.trim()}
          >
            Save bundle
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
