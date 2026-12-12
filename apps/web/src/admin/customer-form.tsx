// Admin panel → Customer form (12 Dec, the developer, as ovio's Settings → Forms): the questions each
// Customer Type is asked when it is added or changed, beyond the basics. Rename one, change its
// choices, ask it of other types or only some Divisions, make it needed, hide it, or add a new one,
// without new programming. One that came with the CRM is hidden, never deleted; answers stay kept.

import { DIVISIONS } from "@2mg/api/divisions";
import type { CustomerField, CustomerFieldList } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { api } from "../api";
import { Button, CARD, Dialog, Field, INPUT, PageHead, PageState, Problem, useAction } from "../ui";

const KINDS: { key: string; label: string }[] = [
  { key: "patient", label: "Patient" },
  { key: "doctor", label: "Doctor" },
  { key: "hospital", label: "Hospital" },
  { key: "drugstore", label: "Drugstore" },
  { key: "distributor", label: "Distributor" },
  { key: "government", label: "Government buyer" },
];

const TYPE_WORDS: Record<CustomerField["type"], string> = {
  text: "Short text",
  long_text: "Long text",
  number: "Number",
  money: "Money (₱)",
  date: "Date",
  phone: "Phone",
  choice: "Pick one",
  multi_choice: "Pick several",
};

const kindWords = (kinds: string[]) =>
  kinds.length ? kinds.map((key) => KINDS.find((one) => one.key === key)?.label ?? key).join(", ") : "Every type";

export function CustomerFormPage() {
  const list = useQuery({ queryKey: ["customer-fields"], queryFn: () => api<CustomerFieldList>("/api/customer-fields") });
  const [editing, setEditing] = useState<CustomerField | "new" | null>(null);
  if (!list.data) return <PageState query={list} what="the customer form" />;
  const { fields, can } = list.data;
  const sections = [...new Set(fields.map((field) => field.section))];
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Customer form"
        sub="The questions each Customer Type is asked when a customer is added, beyond the name, phone and address."
        actions={
          can.edit ? (
            <Button variant="primary" onClick={() => setEditing("new")}>
              New question
            </Button>
          ) : undefined
        }
      />
      {sections.map((section) => (
        <div key={section} className={`${CARD} overflow-x-auto`}>
          <div className="border-b border-line px-3 py-2 text-sm font-semibold">{section}</div>
          <table className="w-full text-sm">
            <thead className="text-left text-ink-2">
              <tr>
                <th className="p-2">Question</th>
                <th className="p-2">Answer</th>
                <th className="p-2">Asked of</th>
                <th className="p-2">Divisions</th>
                <th className="p-2">Needed</th>
                <th className="p-2">Shown</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {fields
                .filter((field) => field.section === section)
                .map((field) => (
                  <tr key={field.id} className={`border-t border-line ${field.hidden ? "text-ink-2" : ""}`}>
                    <td className="p-2">
                      <div className="font-medium">{field.label}</div>
                      {field.options.length > 0 && <div className="text-xs text-ink-2">{field.options.join(" · ")}</div>}
                    </td>
                    <td className="p-2 whitespace-nowrap">{TYPE_WORDS[field.type]}</td>
                    <td className="p-2">{kindWords(field.kinds)}</td>
                    <td className="p-2">{field.divisions.length ? field.divisions.join(", ") : "Every Division"}</td>
                    <td className="p-2">{field.required ? "Yes" : "No"}</td>
                    <td className="p-2">{field.hidden ? "Hidden" : "Yes"}</td>
                    <td className="p-2 text-right">
                      {can.edit && (
                        <Button small onClick={() => setEditing(field)}>
                          Change
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ))}
      {editing && <QuestionDialog field={editing === "new" ? null : editing} sections={sections} onClose={() => setEditing(null)} />}
    </div>
  );
}

function QuestionDialog({ field, sections, onClose }: { field: CustomerField | null; sections: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const act = useAction();
  const [label, setLabel] = useState(field?.label ?? "");
  const [type, setType] = useState<CustomerField["type"]>(field?.type ?? "text");
  const [section, setSection] = useState(field?.section ?? "More about them");
  const [options, setOptions] = useState((field?.options ?? []).join("\n"));
  const [kinds, setKinds] = useState<string[]>(field?.kinds ?? []);
  const [divisions, setDivisions] = useState<string[]>(field?.divisions ?? []);
  const [required, setRequired] = useState(field?.required ?? false);
  const [hidden, setHidden] = useState(field?.hidden ?? false);
  const [help, setHelp] = useState(field?.help ?? "");
  const picks = type === "choice" || type === "multi_choice";

  function submit(event: FormEvent) {
    event.preventDefault();
    void act
      .run(async () => {
        await api(field ? `/api/customer-fields/${field.id}` : "/api/customer-fields", {
          body: {
            label,
            type,
            section,
            options: picks ? options.split("\n").map((one) => one.trim()).filter(Boolean) : [],
            kinds,
            divisions,
            required,
            hidden,
            help: help.trim() || null,
          },
        });
        await qc.invalidateQueries({ queryKey: ["customer-fields"] });
      })
      .then((ok) => ok && onClose());
  }

  const toggle = (list: string[], one: string, on: boolean) => (on ? [...list, one] : list.filter((x) => x !== one));

  return (
    <Dialog title={field ? `Change "${field.label}"` : "New question"} onClose={onClose} busy={act.busy} wide>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Question" error={act.at("label")}>
            {(props) => <input {...props} className={INPUT} value={label} onChange={(event) => setLabel(event.target.value)} />}
          </Field>
          <Field label="Answer" error={act.at("type")}>
            {(props) => (
              <select {...props} className={INPUT} value={type} disabled={Boolean(field)} onChange={(event) => setType(event.target.value as CustomerField["type"])}>
                {Object.entries(TYPE_WORDS).map(([key, words]) => (
                  <option key={key} value={key}>
                    {words}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label="Section" error={act.at("section")}>
          {(props) => (
            <>
              <input {...props} className={INPUT} list="question-sections" value={section} onChange={(event) => setSection(event.target.value)} />
              <datalist id="question-sections">
                {sections.map((one) => (
                  <option key={one} value={one} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        {picks && (
          <Field label="Choices (one a line)" error={act.at("options")}>
            {(props) => <textarea {...props} rows={4} className={INPUT} value={options} onChange={(event) => setOptions(event.target.value)} />}
          </Field>
        )}
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Asked of</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {KINDS.map((one) => (
              <label key={one.key} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={kinds.includes(one.key)} onChange={(event) => setKinds(toggle(kinds, one.key, event.target.checked))} />
                {one.label}
              </label>
            ))}
          </div>
          <span className="text-xs text-ink-2">None ticked: every Customer Type.</span>
        </fieldset>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Divisions</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {DIVISIONS.map((one) => (
              <label key={one} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={divisions.includes(one)} onChange={(event) => setDivisions(toggle(divisions, one, event.target.checked))} />
                {one}
              </label>
            ))}
          </div>
          <span className="text-xs text-ink-2">None ticked: every Division's people are asked it.</span>
        </fieldset>
        <Field label="Help under it (optional)" error={act.at("help")}>
          {(props) => <input {...props} className={INPUT} value={help} onChange={(event) => setHelp(event.target.value)} />}
        </Field>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} />
            Needed: a customer can't be saved without it
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={hidden} onChange={(event) => setHidden(event.target.checked)} />
            Hidden: not asked any more (answers stay kept)
          </label>
        </div>
        <Problem message={act.general(["label", "type", "section", "options", "help"])} />
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={act.busy}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
