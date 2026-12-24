// Adding or changing a customer. While a name or number is typed it asks the API whether this
// is someone already on file, so the same hospital or patient isn't added twice.

import { DIVISION_BUYERS, divisionOf } from "@2mg/api/divisions";
import type {
  CustomerCan,
  CustomerDetail,
  CustomerKind,
  CustomerList,
  CustomerField,
  CustomerFieldList,
  CustomerMatch,
  ProfileValue,
  CustomerPaperKind,
  PaymentTerms,
} from "@2mg/api/types";
import { FileCheck2, Paperclip, TriangleAlert, UserCheck, X } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { PlacePicker, type PickedPlace } from "../places/place-picker";
import { AddressInput } from "../places/address-input";
import { PAPER_ACCEPT } from "../photo";
import { Button, Dialog, Field, INPUT, Problem, useAction } from "../ui";
import { Notice } from "../notice";
import { PhoneInput } from "../phone-input";

/** The kinds that buy with a licence to operate: the hub asked them for it and three papers. */
const LICENSED: CustomerKind[] = ["hospital", "distributor", "drugstore"];
const CUSTOMER_PAPERS: { kind: CustomerPaperKind; label: string }[] = [
  { kind: "bir_2303", label: "BIR 2303" },
  { kind: "lto_permit", label: "LTO permit" },
  { kind: "business_permit", label: "Business permit" },
];
/** What a licence to operate is for, as Zoho's customers had it (any other can be typed). */
const LTO_TYPES = [
  "Hospital",
  "Drugstore",
  "Drug Wholesaler",
  "Drug Distributor-Wholesaler",
  "Drug Importer/Wholesaler",
  "Drug Importer/Exporter/Wholesaler",
  "Drug Importer",
  "Medical Device Distributor-Wholesaler",
];

/** The value, a moment after it stops changing. */
function useSettled<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export function CustomerDialog(props: {
  can: CustomerCan;
  kinds: CustomerList["kinds"];
  /** The kind a new customer starts as (the list it is added from). */
  kind?: CustomerKind;
  /** Only this kind may be added (the order form's "Add a new doctor"): no kind to pick. */
  onlyKind?: boolean;
  /** The name typed before the window opened (the doctor searched for and not found). */
  name?: string;
  /** Changing this customer instead of adding one. */
  detail?: CustomerDetail;
  /** The Division the customer is added for (the order form's picked one); else the seller's own. */
  division?: string | null;
  onClose: () => void;
  onSaved?: (id: number, name: string) => void;
  /** Picking a customer already on file (the order form): "Use this one" instead of Open. */
  onPick?: (id: number, name: string) => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const now = props.detail?.customer;
  // Only the kinds the Division sells to (12 Dec, the developer: "adding a customer is based on the
  // user's Division"): RX Business adds patients and doctors, B2B drugstores and distributors. A
  // seller's own Division(s) unless one is given; Management, the CEO and the Admin add any kind.
  const me = useMe().data;
  const ownDivisions = props.division
    ? [props.division]
    : me && !["management", "admin", "ceo"].includes(me.role)
      ? (me.divisions ?? (me.channel?.division ? [me.channel.division] : [])).map(divisionOf).filter((one): one is string => Boolean(one))
      : [];
  const allowed = new Set(ownDivisions.flatMap((one) => DIVISION_BUYERS[one] ?? []));
  const kinds = allowed.size ? props.kinds.filter((entry) => allowed.has(entry.key)) : props.kinds;
  const [kind, setKind] = useState<CustomerKind>(
    now?.kind ?? (props.kind && (props.onlyKind || kinds.some((entry) => entry.key === props.kind)) ? props.kind : (kinds[0]?.key ?? props.kind ?? "hospital")),
  );
  // The Customer Type is picked first, on its own (15 Dec, the developer: Add Customer, then the
  // type, then the form), unless there is only one to pick or it is fixed already.
  const [picking, setPicking] = useState(!now && !props.onlyKind && kinds.length > 1);
  const [name, setName] = useState(now?.name ?? props.name ?? "");
  // A patient's or doctor's title, first and last name (getmeds-system's form, 12 Dec); the name the
  // lists show is made of them. One on file from before has its name split once to start from.
  const person = kind === "patient" || kind === "doctor";
  const started = splitName(now && !now.firstName && !now.lastName ? now.name : now ? "" : (props.name ?? ""));
  const [title, setTitle] = useState(now?.title ?? started.title ?? (props.kind === "doctor" ? "Dr." : ""));
  const [firstName, setFirstName] = useState(now?.firstName ?? started.first);
  const [lastName, setLastName] = useState(now?.lastName ?? started.last);
  const fullName = person ? [kind === "doctor" ? title : "", firstName.trim(), lastName.trim()].filter(Boolean).join(" ") : name.trim();
  useEffect(() => {
    if (kind === "doctor" && !title) setTitle("Dr.");
    // A patient has no title (12 Dec, the developer): only a doctor's name carries one.
    if (kind !== "doctor" && title) setTitle("");
  }, [kind]);
  // Where the medicine goes, when it isn't the address (getmeds-system's Shipping address).
  const [sameDelivery, setSameDelivery] = useState(!now?.deliveryAddress);
  const [deliveryAddress, setDeliveryAddress] = useState(now?.deliveryAddress ?? "");
  // A business's person to call (getmeds-system's contact person).
  const [contactName, setContactName] = useState(now?.contactName ?? "");
  const [contactRole, setContactRole] = useState(now?.contactRole ?? "");
  const [contactPhone, setContactPhone] = useState(now?.contactPhone ?? "");
  // The Customer Type's own questions (ovio's forms; the Admin keeps the list).
  const questions = useQuery({ queryKey: ["customer-fields"], queryFn: () => api<CustomerFieldList>("/api/customer-fields") });
  const asked = (questions.data?.fields ?? []).filter(
    (field) =>
      !field.hidden &&
      (field.kinds.length === 0 || field.kinds.includes(kind)) &&
      (field.divisions.length === 0 || ownDivisions.length === 0 || field.divisions.some((one) => ownDivisions.includes(one))),
  );
  const [answers, setAnswers] = useState<Record<string, ProfileValue>>(() => shownAnswers(now?.profile ?? {}, questions.data?.fields));
  // The questions came after the window opened: show the answers on file in their own shape (money in pesos).
  const answersShown = useRef(Boolean(questions.data));
  useEffect(() => {
    if (answersShown.current || !questions.data) return;
    answersShown.current = true;
    setAnswers(shownAnswers(now?.profile ?? {}, questions.data.fields));
  }, [questions.data]);
  const [phone, setPhone] = useState(now?.phone ?? "");
  const [email, setEmail] = useState(now?.email ?? "");
  // Asked every time, as on a new enquiry: each step of their orders is emailed to them. "No
  // email" says they truly have none (a doctor who only texts, a small clinic).
  // The town and barangay picked from the PSA's list (30 Nov, places phase B); a town typed before
  // stays shown beside the picker until one is picked.
  const [place, setPlace] = useState<PickedPlace>({ town: now?.townCode ?? null, barangay: now?.barangayCode ?? null });
  const typedBefore = now && !now.townCode ? now.city : null;
  const [address, setAddress] = useState(now?.address ?? "");
  const [specialty, setSpecialty] = useState(now?.specialty ?? "");
  // Where a doctor works, picked from the hospitals on file (29 Nov, the walk: no screen tied a
  // doctor to his hospital; the edit window kept what was there and offered no pick).
  const [worksAt, setWorksAt] = useState<{ id: number; name: string } | null>(
    now?.worksAtId ? { id: now.worksAtId, name: now.worksAt ?? "" } : null,
  );
  const [findHospital, setFindHospital] = useState("");
  const hospitals = useQuery({
    queryKey: ["customers", "list", "hospital", findHospital.trim(), "works-at"],
    queryFn: () => api<CustomerList>(`/api/customers?kind=hospital&q=${encodeURIComponent(findHospital.trim())}`),
    enabled: kind === "doctor" && !worksAt && findHospital.trim().length >= 1,
  });
  const [licenceNo, setLicenceNo] = useState(now?.licenceNo ?? "");
  const [licenceExpires, setLicenceExpires] = useState(now?.licenceExpires ?? "");
  const [tin, setTin] = useState(now?.tin ?? "");
  const [licenceOwner, setLicenceOwner] = useState(now?.licenceOwner ?? "");
  const [ltoType, setLtoType] = useState(now?.ltoType ?? "");
  const [licenceIssued, setLicenceIssued] = useState(now?.licenceIssued ?? "");
  const [files, setFiles] = useState<Partial<Record<CustomerPaperKind, File>>>({});
  // A distributor or drugstore may follow up its papers (the hub's "submit anyway").
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [note, setNote] = useState(now?.note ?? "");
  const [areaId, setAreaId] = useState(String(now?.areaId ?? ""));
  const [terms, setTerms] = useState<PaymentTerms>(now?.paymentTerms ?? "advance");
  const [days, setDays] = useState(String(now?.paymentDays ?? ""));
  const [credit, setCredit] = useState(now?.creditLimit ? String(now.creditLimit / 100) : "");

  const business = kind !== "patient";
  const contactAsked = kind === "hospital" || kind === "drugstore" || kind === "distributor" || kind === "government";
  const licensed = LICENSED.includes(kind);
  const onFile = new Set((props.detail?.papers ?? []).map((paper) => paper.kind));
  // The hub's list, missing from what is typed and attached.
  const lacking = licensed
    ? [
        ...(tin.trim() ? [] : ["TIN"]),
        ...(licenceOwner.trim() ? [] : ["licence owner"]),
        ...(licenceNo.trim() ? [] : ["LTO number"]),
        ...(ltoType.trim() ? [] : ["LTO type"]),
        ...(licenceIssued ? [] : ["issue date"]),
        ...(licenceExpires ? [] : ["expiry date"]),
        ...CUSTOMER_PAPERS.filter((paper) => !files[paper.kind] && !onFile.has(paper.kind)).map(
          (paper) => paper.label,
        ),
      ]
    : [];
  // From the field a hospital is added whole (the hub's "Hospital Creation Restricted"); a
  // distributor or drugstore with something missing goes on once its follow-up is promised.
  const blocked = false;
  // A business's licence and papers, folded when adding: they are asked on its first order.
  const [papersOpen, setPapersOpen] = useState(false);
  // The name is checked only once it is whole (12 Dec, the developer): a person's first and last
  // name, a business's name of 5 letters or more. "Dr. A" alone no longer lists every doctor.
  const nameWhole = person
    ? firstName.trim().length >= 2 && lastName.trim().length >= 2
    : name.trim().length >= 5;
  const typed = useSettled({
    name: nameWhole ? fullName : "",
    phone: phone.trim(),
    kind,
    licence: kind === "doctor" ? licenceNo.trim() : "",
  });
  const check = useQuery({
    queryKey: ["customers", "check", typed],
    queryFn: async () =>
      (
        await api<{ matches: CustomerMatch[] }>(
          `/api/customers/check?kind=${typed.kind}&name=${encodeURIComponent(typed.name)}&phone=${encodeURIComponent(typed.phone)}&licence=${encodeURIComponent(typed.licence)}`,
        )
      ).matches,
    enabled:
      !now &&
      (typed.name.length > 0 || typed.phone.replace(/\D/g, "").length >= 7 || typed.licence.replace(/\D/g, "").length >= 4),
  });
  const matches = now ? [] : (check.data ?? []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    // Only the type, the name and the phone are needed to add a customer (12 Dec, the developer):
    // what the order needs (the address, a business's licence and papers) is asked on its order and
    // goes onto this same file.
    let saved = now?.id;
    const done = await action.run(async () => {
      const body = {
        kind,
        name: fullName,
        title: person ? title || null : null,
        firstName: person ? firstName : null,
        lastName: person ? lastName : null,
        deliveryAddress: sameDelivery ? null : deliveryAddress,
        contactName: contactAsked ? contactName : null,
        contactRole: contactAsked ? contactRole : null,
        contactPhone: contactAsked ? contactPhone : null,
        profile: profileToSend(asked, answers),
        phone,
        email,
        // A picked town names itself on the server; an old typed one is kept as it was.
        city: place.town ? null : (typedBefore ?? null),
        townCode: place.town,
        barangayCode: place.barangay,
        address,
        specialty: kind === "doctor" ? specialty : null,
        worksAt: kind === "doctor" ? (worksAt?.id ?? null) : null,
        licenceNo,
        licenceExpires: licenceExpires || null,
        tin,
        licenceOwner: licensed ? licenceOwner : null,
        ltoType: licensed ? ltoType : null,
        licenceIssued: licensed ? licenceIssued || null : null,
        note,
        ...(props.can.manage
          ? {
              areaId: areaId ? Number(areaId) : null,
              paymentTerms: terms,
              paymentDays: terms === "days" ? Number(days) || null : null,
              creditLimit: credit.trim()
                ? Math.round(Number(credit.replace(/,/g, "")) * 100)
                : null,
            }
          : {}),
      };
      if (now) await api(`/api/customers/${now.id}`, { body });
      else saved = (await api<{ id: number }>("/api/customers", { body })).id;
    });
    if (!done) return;
    // Its papers, each on its own: one that fails can be added again from the customer's page.
    const failed: string[] = [];
    for (const paper of CUSTOMER_PAPERS) {
      const file = files[paper.kind];
      if (!file || !saved) continue;
      const form = new FormData();
      form.set("kind", paper.kind);
      form.set("file", file);
      try {
        await api(`/api/customers/${saved}/papers`, { body: form });
      } catch {
        failed.push(paper.label);
      }
    }
    await queries.invalidateQueries({ queryKey: ["customers"] });
    // A doctor's field details read where he works too (29 Nov).
    await queries.invalidateQueries({ queryKey: ["mr"] });
    if (failed.length) {
      setFileProblem(
        `Saved, but ${failed.join(" and ")} didn't upload: add it again on the customer's page.`,
      );
      return;
    }
    props.onClose();
    if (saved) props.onSaved?.(saved, fullName);
  }

  const label = props.kinds.find((entry) => entry.key === kind)?.label ?? "customer";

  return (
    <Dialog
      title={now ? `Edit ${now.name}` : props.onlyKind && kind === "doctor" ? "Add a new doctor" : "Add a customer"}
      sub="A customer is known by their phone number: one number, one customer. Each gets a CUS number."
      onClose={props.onClose}
      busy={action.busy}
      wide
    >
      {picking ? (
        <KindPicker
          kinds={kinds}
          picked={kind}
          onPick={(one) => {
            setKind(one);
            setPicking(false);
          }}
        />
      ) : (
      <form onSubmit={submit} className="flex flex-col gap-4">
        {!now && !props.onlyKind && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-[13px]">
            <span>
              <span className="text-slate-500">{groupOf(kind)} · </span>
              <span className="font-semibold text-slate-900">{label}</span>
            </span>
            {kinds.length > 1 && (
              <button type="button" onClick={() => setPicking(true)} className="text-xs font-semibold text-brand hover:underline">
                Change type
              </button>
            )}
          </div>
        )}
        <SectionHead first>Customer Details</SectionHead>
        {/* The name first, then the phone (12 Dec, the developer): a person's title, first and
            last name on one line; an existing customer shows once the name or number is whole. */}
        {person ? (
          <div className={`grid gap-3 ${kind === "doctor" ? "sm:grid-cols-[7rem_1fr_1fr]" : "sm:grid-cols-2"}`}>
            {kind === "doctor" && (
            <Field label="Title" error={action.at("title")}>
              {(field) => (
                <select {...field} className={INPUT} value={title} onChange={(event) => setTitle(event.target.value)}>
                  {["Dr.", "Dra."].map((one) => (
                    <option key={one} value={one}>
                      {one}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            )}
            <Field label="First name" error={action.at("firstName") ?? action.at("name")}>
              {(field) => <input {...field} className={INPUT} value={firstName} onChange={(event) => setFirstName(event.target.value)} />}
            </Field>
            <Field label="Last name" error={action.at("lastName")}>
              {(field) => <input {...field} className={INPUT} value={lastName} onChange={(event) => setLastName(event.target.value)} />}
            </Field>
          </div>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {!person && (
            <Field label={`${label}'s name`} error={action.at("name")}>
              {(field) => (
                <input
                  {...field}
                  className={INPUT}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              )}
            </Field>
          )}
          <Field label="Phone" error={action.at("phone")}>
            {(field) => (
              <PhoneInput {...field} className={INPUT} value={phone} onValue={setPhone} />
            )}
          </Field>
        </div>

        {/* One doctor, one entry (Aryan, 27 Nov): a doctor is known by their PRC licence number,
            which is on every prescription; one already on file shows as soon as it is typed. */}
        {kind === "doctor" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="PRC licence no." error={action.at("licenceNo")}>
              {(field) => (
                <input
                  {...field}
                  className={`${INPUT} font-mono`}
                  inputMode="numeric"
                  placeholder="e.g. 0123456 (on their prescription)"
                  value={licenceNo}
                  onChange={(event) => setLicenceNo(event.target.value)}
                />
              )}
            </Field>
            <p className="self-end pb-2.5 text-[11.5px] leading-snug text-slate-500">
              One doctor, one entry: no two doctors have the same PRC number.
            </p>
            <div className="sm:col-span-2">
              <Field label="Works at (his hospital)" error={action.at("worksAt")}>
                {(field) =>
                  worksAt ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                      <span className="font-medium text-slate-900">{worksAt.name}</span>
                      <button
                        type="button"
                        aria-label="Take the hospital off"
                        onClick={() => setWorksAt(null)}
                        className="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <input
                        {...field}
                        className={INPUT}
                        placeholder="Search a hospital"
                        value={findHospital}
                        onChange={(event) => setFindHospital(event.target.value)}
                      />
                      {findHospital.trim() && (
                        <ul className="mt-1 flex max-h-48 flex-col overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                          {(hospitals.data?.rows ?? []).length === 0 && (
                            <li className="px-3 py-2 text-[13px] text-slate-500">
                              {hospitals.isPending ? "Reading…" : "No hospital matches. Add the hospital first, then pick it here."}
                            </li>
                          )}
                          {(hospitals.data?.rows ?? []).slice(0, 8).map((row) => (
                            <li key={row.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  setWorksAt({ id: row.id, name: row.name });
                                  setFindHospital("");
                                }}
                                className="w-full px-3 py-2 text-left text-[13px] hover:bg-slate-50"
                              >
                                <span className="font-semibold text-slate-900">{row.name}</span>
                                {row.city && <span className="text-slate-500"> · {row.city}</span>}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )
                }
              </Field>
            </div>
          </div>
        )}

        {matches[0] && (() => {
          const match = matches[0];
          const others = matches.length - 1;
          return (
            <Notice icon={UserCheck} title={`${match.name} is already on file`}>
              <span className="text-xs text-slate-800">
                {props.kinds.find((entry) => entry.key === match.kind)?.label}
                {match.city ? ` · ${match.city}` : ""}
                {match.medrep ? ` · looked after by ${match.medrep}` : ""}
                {match.why === "phone" ? " · same phone number" : match.why === "licence" ? " · same PRC number" : ""}
              </span>
              {/* A doctor already on file may be named on an order whoever looks after him: the
                  order only says who sent the patient. */}
              {(match.mine || (props.onlyKind && props.onPick && match.kind === kind)) &&
                (props.onPick ? (
                  <button
                    type="button"
                    onClick={() => {
                      props.onPick?.(match.id, match.name);
                      props.onClose();
                    }}
                    className="ml-2 text-xs font-semibold text-brand-dark underline-offset-2 hover:underline"
                  >
                    Use this one
                  </button>
                ) : (
                  <Link to={`/customers/${match.id}`} onClick={props.onClose} className="ml-2 text-xs font-semibold text-brand-dark">
                    Open
                  </Link>
                ))}
              {others > 0 && (
                <span className="mt-1 block text-xs text-slate-600">
                  Also close: {matches.slice(1).map((m) => m.name).join(", ")}.
                </span>
              )}
            </Notice>
          );
        })()}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Field
              label="Email"
              error={action.at("email")}
            >
              {(field) => (
                <input
                  {...field}
                  className={INPUT}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              )}
            </Field>
          </div>
        </div>
        {contactAsked && (
          // Two columns, not three (23 Dec, the developer: "anlawak lawak di kayang ma spread?"): the
          // phone's country picker needs room, or the number box is squeezed to nothing.
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Person to call" error={action.at("contactName")}>
              {(field) => <input {...field} className={INPUT} value={contactName} onChange={(event) => setContactName(event.target.value)} />}
            </Field>
            <Field label="Their position" error={action.at("contactRole")}>
              {(field) => (
                <>
                  <input
                    {...field}
                    className={INPUT}
                    list="contact-roles"
                    placeholder="Purchaser, pharmacist…"
                    value={contactRole}
                    onChange={(event) => setContactRole(event.target.value)}
                  />
                  <datalist id="contact-roles">
                    {["Purchaser", "Purchase head", "Pharmacist", "OR nurse", "Owner", "Manager", "BAC secretariat"].map((one) => (
                      <option key={one} value={one} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>
            <Field label="Their phone" error={action.at("contactPhone")}>
              {(field) => (
                <PhoneInput {...field} className={INPUT} value={contactPhone} onValue={setContactPhone} />
              )}
            </Field>
          </div>
        )}
        <SectionHead>Delivery Address</SectionHead>
        <PlacePicker
          value={place}
          onChange={setPlace}
          typedBefore={typedBefore}
          townError={action.at("townCode") ?? action.at("city")}
          barangayError={action.at("barangayCode")}
        />
        <Field label="Street address (house, street, building)" error={action.at("address")}>
          {(field) => (
            <input
              {...field}
              className={INPUT}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          )}
        </Field>
        <label className="-mt-2 flex items-center gap-2 text-[12.5px] text-slate-700">
          <input type="checkbox" checked={sameDelivery} onChange={(event) => setSameDelivery(event.target.checked)} />
          Deliver to this address
        </label>
        {!sameDelivery && (
          <AddressInput label="Deliver to" value={deliveryAddress} onChange={setDeliveryAddress} error={action.at("deliveryAddress")} />
        )}
        <SectionHead>Attachments</SectionHead>
        {!licensed && (
          <div className="text-xs text-slate-500">
            {kind === "patient" ? "Their ID and prescription are attached on their order." : "Nothing to attach now: the order asks for what it needs."}
          </div>
        )}
        {licensed && !now && !papersOpen && (
          <button
            type="button"
            onClick={() => setPapersOpen(true)}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left text-xs"
          >
            <span className="font-semibold text-slate-700">Licence and papers</span>
            <span className="text-slate-500">Optional now · asked on their first order · add now</span>
          </button>
        )}
        {licensed && (now || papersOpen) && (
          // The hub's new-customer form for a business: its licence to operate and three papers.
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Paperclip className="size-4 text-brand" aria-hidden="true" /> Licence and papers
              <span className="font-normal text-slate-500">
                {now ? "· Management checks what is missing" : "· what isn't here now is asked on their first order"}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="TIN" error={action.at("tin")}>
                {(field) => (
                  <input {...field} className={INPUT} value={tin} onChange={(event) => setTin(event.target.value)} />
                )}
              </Field>
              <Field label="Licence owner">
                {(field) => (
                  <input
                    {...field}
                    className={INPUT}
                    value={licenceOwner}
                    onChange={(event) => setLicenceOwner(event.target.value)}
                  />
                )}
              </Field>
              <Field label="LTO number" error={action.at("licenceNo")}>
                {(field) => (
                  <input
                    {...field}
                    className={INPUT}
                    value={licenceNo}
                    onChange={(event) => setLicenceNo(event.target.value)}
                  />
                )}
              </Field>
              <Field label="LTO type">
                {(field) => (
                  <>
                    <input
                      {...field}
                      list="lto-types"
                      className={INPUT}
                      value={ltoType}
                      onChange={(event) => setLtoType(event.target.value)}
                    />
                    <datalist id="lto-types">
                      {LTO_TYPES.map((type) => (
                        <option key={type} value={type} />
                      ))}
                    </datalist>
                  </>
                )}
              </Field>
              <Field label="Issued on">
                {(field) => (
                  <input
                    {...field}
                    type="date"
                    className={INPUT}
                    value={licenceIssued}
                    onChange={(event) => setLicenceIssued(event.target.value)}
                  />
                )}
              </Field>
              <Field label="Valid until" error={action.at("licenceExpires")}>
                {(field) => (
                  <input
                    {...field}
                    type="date"
                    className={INPUT}
                    value={licenceExpires}
                    onChange={(event) => setLicenceExpires(event.target.value)}
                  />
                )}
              </Field>
            </div>
            <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200">
              {CUSTOMER_PAPERS.map((paper) => {
                const file = files[paper.kind];
                return (
                  <li key={paper.kind} className="flex min-h-11 items-center justify-between gap-3 px-3 py-1.5">
                    <span className="text-[13px] text-slate-900">
                      {paper.label}
                      {onFile.has(paper.kind) && !file && (
                        <span className="ml-2 text-[11px] text-good">On file</span>
                      )}
                    </span>
                    {file ? (
                      <span className="flex min-w-0 items-center gap-2 text-xs">
                        <FileCheck2 className="size-4 shrink-0 text-good" aria-hidden="true" />
                        <span className="max-w-40 truncate font-semibold text-good" title={file.name}>
                          {file.name}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove the ${paper.label}`}
                          onClick={() => setFiles((all) => ({ ...all, [paper.kind]: undefined }))}
                          className="grid size-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <X className="size-3.5" />
                        </button>
                      </span>
                    ) : (
                      <label className="inline-flex h-9 cursor-pointer items-center rounded-lg px-2 text-xs font-semibold text-brand hover:bg-brand-tint">
                        {onFile.has(paper.kind) ? "Add newer" : "Attach"}
                        <input
                          type="file"
                          accept={PAPER_ACCEPT}
                          className="sr-only"
                          onChange={(event) => {
                            const chosen = event.target.files?.[0];
                            if (chosen) setFiles((all) => ({ ...all, [paper.kind]: chosen }));
                            event.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
            {lacking.length > 0 && !now && (
              <span className="text-xs text-slate-500">
                Still missing: {lacking.join(", ")}. The order form asks for them on their first order.
              </span>
            )}
          </div>
        )}

        <SectionHead>Order Details</SectionHead>
        <div className="text-[13px] text-slate-700">
          Orders at the <span className="font-semibold">{label.toLowerCase()} price</span> ·{" "}
          {kind === "patient"
            ? "a patient's own order (Senior / PWD is picked on the order)"
            : kind === "hospital" || kind === "government"
              ? "with their PO: we receive their purchase order"
              : "no PO: they receive our sales order"}
        </div>
        {asked.length > 0 && (
          <ProfileQuestions fields={asked} answers={answers} onChange={setAnswers} errorAt={action.at} />
        )}

        {/* What isn't needed to place an order, folded: open it to add more. */}
        <details
          open={Boolean(specialty || (!licensed && ((kind !== "doctor" && licenceNo) || licenceExpires || tin)) || note)}
          className="group rounded-xl border border-slate-200 bg-white"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900">
            More details
            <span className="text-[11px] font-normal text-slate-400">
              {business && !licensed ? (kind === "doctor" ? "Specialty, licence expiry, TIN, note" : "LTO, TIN, note") : "Note"} ·
              optional
            </span>
          </summary>
          <div className="flex flex-col gap-3 border-t border-slate-100 p-3">
            {kind === "doctor" && (
              <Field label="Specialty">
                {(field) => (
                  <input
                    {...field}
                    className={INPUT}
                    placeholder="Oncology"
                    value={specialty}
                    onChange={(event) => setSpecialty(event.target.value)}
                  />
                )}
              </Field>
            )}
            {business && !licensed && (
              <div className="grid gap-3 sm:grid-cols-3">
                {kind !== "doctor" && (
                  <Field label="LTO number">
                    {(field) => (
                      <input
                        {...field}
                        className={INPUT}
                        value={licenceNo}
                        onChange={(event) => setLicenceNo(event.target.value)}
                      />
                    )}
                  </Field>
                )}
                <Field label={kind === "doctor" ? "PRC licence valid until" : "Valid until"} error={action.at("licenceExpires")}>
                  {(field) => (
                    <input
                      {...field}
                      className={INPUT}
                      type="date"
                      value={licenceExpires}
                      onChange={(event) => setLicenceExpires(event.target.value)}
                    />
                  )}
                </Field>
                <Field label="TIN">
                  {(field) => (
                    <input
                      {...field}
                      className={INPUT}
                      value={tin}
                      onChange={(event) => setTin(event.target.value)}
                    />
                  )}
                </Field>
              </div>
            )}

            <Field label="Note">
              {(field) => (
                <input
                  {...field}
                  className={INPUT}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              )}
            </Field>
          </div>
        </details>

        <SectionHead>Terms and Conditions</SectionHead>
        {props.can.manage && (
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-xs font-semibold text-slate-600">Set by Management</div>
            <div className="grid gap-3 sm:grid-cols-3">
              {props.detail && (
                <Field label={now?.byMap ? "Area (from the map)" : "Area"}>
                  {(field) => (
                    <select
                      {...field}
                      className={INPUT}
                      value={areaId}
                      // A doctor's or hospital's HQ follows the map when its town lies in a
                      // territory (30 Nov): the head moves it there, not here.
                      disabled={now?.byMap}
                      title={now?.byMap ? "Its town lies in a territory on the map: the division's head or the Admin moves it there." : undefined}
                      onChange={(event) => setAreaId(event.target.value)}
                    >
                      <option value="">No area</option>
                      {props.detail?.areas.map((area) => (
                        <option key={area.id} value={area.id}>
                          {area.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              <Field label="Pays">
                {(field) => (
                  <select
                    {...field}
                    className={INPUT}
                    value={terms}
                    onChange={(event) => setTerms(event.target.value as PaymentTerms)}
                  >
                    <option value="advance">In advance</option>
                    <option value="cod">Cash on delivery</option>
                    <option value="days">On credit</option>
                  </select>
                )}
              </Field>
              {terms === "days" && (
                <Field label="Days to pay" error={action.at("paymentDays")}>
                  {(field) => (
                    <input
                      {...field}
                      className={INPUT}
                      inputMode="numeric"
                      value={days}
                      onChange={(event) => setDays(event.target.value)}
                    />
                  )}
                </Field>
              )}
            </div>
            {terms === "days" && (
              <Field label="Credit limit (₱, optional)" error={action.at("creditLimit")}>
                {(field) => (
                  <input
                    {...field}
                    className={INPUT}
                    inputMode="decimal"
                    value={credit}
                    onChange={(event) => setCredit(event.target.value)}
                  />
                )}
              </Field>
            )}
          </div>
        )}

        {!props.can.manage && (
          <div className="text-xs text-slate-500">
            {now ? "How they pay and their credit limit are set by Management." : "They pay as Management sets after looking them over; you can use this customer at once."}
          </div>
        )}
        {fileProblem && <div className="text-[13px] text-bad">{fileProblem}</div>}
        {/* A refusal about a field shows under that field only (29 Nov, the walk: the same-PRC
            refusal showed twice, there and here). */}
        <Problem
          message={action.general([
            "name",
            "phone",
            "city",
            "townCode",
            "barangayCode",
            "email",
            "licenceNo",
            "tin",
            "worksAt",
            "licenceExpires",
            "paymentDays",
            "creditLimit",
          ])}
        />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={props.onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={action.busy || blocked}
            title={blocked ? `Missing: ${lacking.join(", ")}` : undefined}
          >
            {action.busy ? "Saving…" : now ? "Save" : `Add ${label.toLowerCase()}`}
          </Button>
        </div>
      </form>
      )}
    </Dialog>
  );
}

/** A whole name split to start from: a title in front (Dr., Ms.), the last word the last name. */
function splitName(whole: string): { title: string | null; first: string; last: string } {
  const words = whole.trim().split(/\s+/).filter(Boolean);
  const title = words[0] && /^(dr|mr|ms|mrs)\.?$/i.test(words[0]) ? `${words[0].replace(/\.$/, "").replace(/^./, (c) => c.toUpperCase())}.` : null;
  const rest = title ? words.slice(1) : words;
  if (rest.length <= 1) return { title, first: rest[0] ?? "", last: "" };
  return { title, first: rest.slice(0, -1).join(" "), last: rest[rest.length - 1] ?? "" };
}

/** The answers as the form edits them: money in pesos, numbers as typed. */
function shownAnswers(profile: Record<string, ProfileValue>, fields: CustomerField[] | undefined): Record<string, ProfileValue> {
  const shown: Record<string, ProfileValue> = {};
  for (const [key, value] of Object.entries(profile)) {
    const field = fields?.find((one) => one.key === key);
    shown[key] = field?.type === "money" && typeof value === "number" ? String(value / 100) : typeof value === "number" ? String(value) : value;
  }
  return shown;
}

/** The answers to send: each asked question's, in its kind (money in centavos, numbers as numbers). */
function profileToSend(fields: CustomerField[], answers: Record<string, ProfileValue>): Record<string, ProfileValue> {
  const sent: Record<string, ProfileValue> = {};
  for (const field of fields) {
    const value = answers[field.key];
    if (value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length)) {
      sent[field.key] = null;
      continue;
    }
    if (field.type === "money") sent[field.key] = Math.round(Number(String(value).replace(/,/g, "")) * 100);
    else if (field.type === "number") sent[field.key] = Number(String(value).replace(/,/g, ""));
    else sent[field.key] = value;
  }
  return sent;
}

/** The Customer Type's own questions, in their sections (ovio's forms): folded unless one is needed
 *  or answered. */
function ProfileQuestions({
  fields,
  answers,
  onChange,
  errorAt,
}: {
  fields: CustomerField[];
  answers: Record<string, ProfileValue>;
  onChange: (next: Record<string, ProfileValue>) => void;
  errorAt: (field: string) => string | undefined;
}) {
  const sections = [...new Set(fields.map((field) => field.section))];
  const set = (key: string, value: ProfileValue) => onChange({ ...answers, [key]: value });
  const open = fields.some((field) => field.required || (answers[field.key] !== undefined && answers[field.key] !== "" && answers[field.key] !== null));
  return (
    <details open={open} className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900">
        More about them
        <span className="text-[11px] font-normal text-slate-400">{sections.join(", ")}</span>
      </summary>
      <div className="flex flex-col gap-4 border-t border-slate-100 p-3">
        {sections.map((section) => (
          <div key={section} className="flex flex-col gap-2">
            <div className="text-[11.5px] font-semibold text-slate-700">{section}</div>
            <div className="grid gap-3 sm:grid-cols-2">
              {fields
                .filter((field) => field.section === section)
                .map((field) => {
                  const value = answers[field.key];
                  const label = field.required ? `${field.label} *` : field.label;
                  const wide = field.type === "long_text" || field.type === "multi_choice";
                  return (
                    <div key={field.key} className={wide ? "sm:col-span-2" : undefined}>
                      <Field label={label} error={errorAt(`profile.${field.key}`)}>
                        {(props) =>
                          field.type === "choice" ? (
                            <select {...props} className={INPUT} value={String(value ?? "")} onChange={(event) => set(field.key, event.target.value || null)}>
                              <option value="">Not set</option>
                              {field.options.map((one) => (
                                <option key={one} value={one}>
                                  {one}
                                </option>
                              ))}
                            </select>
                          ) : field.type === "multi_choice" ? (
                            <div id={props.id} className="flex flex-wrap gap-x-4 gap-y-1">
                              {field.options.map((one) => {
                                const list = Array.isArray(value) ? value : [];
                                return (
                                  <label key={one} className="flex items-center gap-1.5 text-[12.5px] text-slate-700">
                                    <input
                                      type="checkbox"
                                      checked={list.includes(one)}
                                      onChange={(event) => set(field.key, event.target.checked ? [...list, one] : list.filter((x) => x !== one))}
                                    />
                                    {one}
                                  </label>
                                );
                              })}
                            </div>
                          ) : field.type === "long_text" ? (
                            <textarea {...props} rows={2} className={INPUT} value={String(value ?? "")} onChange={(event) => set(field.key, event.target.value)} />
                          ) : (
                            <input
                              {...props}
                              className={INPUT}
                              type={field.type === "date" ? "date" : field.type === "phone" ? "tel" : "text"}
                              inputMode={field.type === "number" || field.type === "money" ? "decimal" : undefined}
                              value={String(value ?? "")}
                              onChange={(event) => set(field.key, event.target.value)}
                            />
                          )
                        }
                      </Field>
                      {field.help && <p className="mt-0.5 text-[11px] text-slate-500">{field.help}</p>}
                    </div>
                  );
                })}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

/** Individual or Business: a tag that follows the Customer Type (15 Dec, the developer), never picked. */
const INDIVIDUAL = ["patient", "doctor"];
const groupOf = (kind: string) => (INDIVIDUAL.includes(kind) ? "Individual" : "Business");
const KIND_HINT: Record<string, string> = {
  patient: "Buys for themself",
  doctor: "Buys to dispense, or sends patients",
  distributor: "Buys to resell; no PO",
  hospital: "Sends their purchase order",
  drugstore: "Buys for its shelves; no PO",
  government: "Sends their purchase order, by tender",
};

/** The Add Customer's first step: the Customer Type, Individual ones then Business ones. */
function KindPicker(props: { kinds: CustomerList["kinds"]; picked: string; onPick: (kind: CustomerKind) => void }) {
  return (
    <div className="flex flex-col gap-4">
      {(["Individual", "Business"] as const).map((group) => {
        const here = props.kinds.filter((entry) => groupOf(entry.key) === group);
        if (here.length === 0) return null;
        return (
          <fieldset key={group} className="flex flex-col gap-2">
            <legend className="mb-2 text-xs font-semibold text-slate-600">{group}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {here.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => props.onPick(entry.key)}
                  className={`flex flex-col items-start rounded-xl border px-3.5 py-3 text-left transition-colors hover:border-slate-500 ${
                    props.picked === entry.key ? "border-slate-900" : "border-slate-200"
                  }`}
                >
                  <span className="text-[14px] font-semibold text-slate-900">{entry.label}</span>
                  <span className="text-xs text-slate-500">{KIND_HINT[entry.key] ?? ""}</span>
                </button>
              ))}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

/** A heading of the customer form's five parts, a line above all but the first. */
function SectionHead({ first, children }: { first?: boolean; children: React.ReactNode }) {
  return (
    <h3 className={`text-[14px] font-semibold tracking-tight text-slate-900 ${first ? "" : "border-t border-slate-200 pt-4"}`}>{children}</h3>
  );
}
