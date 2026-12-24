// My profile (/profile, /profile/security): each person's own. Who they are at the top, then in
// small groups (Miller): personal information, contact, emergency contact; what the company sets is
// beside them, only read. Each form's one Save is at its end, live once something changed.

import type { Profile, ProfileContact, ProfileEmail, ProfilePersonal } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AtSign, BriefcaseBusiness, CalendarDays, Camera, IdCard, Inbox, Mail, ShieldAlert, ShieldCheck, UserRoundCheck, UsersRound } from "lucide-react";
import { type FormEvent, type InputHTMLAttributes, useId, useRef, useState } from "react";
import { Link, NavLink, Navigate, useParams } from "react-router-dom";
import { api } from "../api";
import { NoticeMark } from "../notice";
import { ME, useMe } from "../auth";
import { smaller } from "../photo";
import { Button, dayLabel, Field, PageState, Problem, useAction } from "../ui";
import { Avatar } from "./avatar";
import { PROFILE, Section } from "./profile-parts";
import { ProfileSecurity } from "./profile-security";
import { MySignatureCard } from "../hr/signature";
import { APP_HOME } from "../menus";
import { PhoneInput } from "../phone-input";
import { AddressInput } from "../places/address-input";

const SUFFIXES = ["Jr.", "Sr.", "II", "III", "IV", "V"];

export function ProfilePage() {
  const { section } = useParams();
  const me = useMe().data;
  const query = useQuery({
    queryKey: PROFILE,
    queryFn: () => api<Profile>("/api/me/profile"),
    enabled: Boolean(me && !me.viewedBy),
  });
  if (!me || me.viewedBy) return <Navigate to={APP_HOME} replace />;
  if (section && section !== "security") return <Navigate to="/profile" replace />;
  const data = query.data;
  if (!data) return <PageState query={query} what="your profile" />;
  const security = section === "security";

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 [&_.field]:min-h-11">
      <Identity data={data} />
      <nav aria-label="Profile" className="flex gap-1 border-b border-slate-200">
        {(
          [
            ["/profile", "Profile"],
            ["/profile/security", "Security"],
          ] as const
        ).map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `-mb-px flex min-h-11 items-center border-b-2 px-4 text-sm font-semibold ${isActive ? "border-brand text-brand-dark" : "border-transparent text-ink-2 hover:text-ink"}`
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Kept while Security is open: what was typed here isn't lost by looking there. */}
      <div hidden={security}>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-4">
            <Personal saved={data.personal} complete={data.complete} />
            <OtherEmails emails={data.emails} work={data.work} />
            <Contact saved={data.contact} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {!data.security.twoStep.on && (
              // Blue as the app's notes, their dots-and-drawing picture in the bottom-right corner
              // (Aryan, 1 Dec).
              <section className="relative overflow-hidden rounded-2xl bg-[#e8f1fd] p-4 text-slate-900">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldAlert className="size-4 text-brand" aria-hidden="true" /> Protect your account
                </h2>
                {/* Clear of the picture in the corner (Aryan, 1 Dec): never under it. */}
                <p className="mt-1 pr-24 text-sm text-slate-600">Two-step sign-in is off. It takes a minute to set up.</p>
                <Link
                  to="/profile/security"
                  className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-brand-dark hover:underline"
                >
                  Set it up
                </Link>
                {/* Big, as the picture he gave (Aryan, 1 Dec), laid over the corner: the box keeps its own size. */}
                <span className="pointer-events-none absolute right-3 bottom-3 origin-bottom-right scale-[2.1]">
                  <NoticeMark icon={ShieldCheck} />
                </span>
              </section>
            )}
            <Work work={data.work} />
            <MySignatureCard inProfile />
          </div>
        </div>
      </div>
      {security && <ProfileSecurity security={data.security} />}
    </div>
  );
}

function Identity({ data }: { data: Profile }) {
  const me = useMe().data;
  const queries = useQueryClient();
  const action = useAction();
  const input = useRef<HTMLInputElement>(null);
  if (!me) return null;

  async function refresh() {
    await Promise.all([queries.invalidateQueries({ queryKey: ME }), queries.invalidateQueries({ queryKey: PROFILE })]);
  }
  async function pick(file: File | undefined) {
    if (!file) return;
    await action.run(async () => {
      const form = new FormData();
      form.set("file", await smaller(file));
      await api("/api/me/photo", { body: form });
      await refresh();
    });
    if (input.current) input.current.value = "";
  }

  return (
    <section className="flex items-center gap-4 rounded-xl bg-white py-2 sm:gap-5 sm:py-3">
      <button
        type="button"
        disabled={action.busy}
        onClick={() => input.current?.click()}
        aria-label="Change profile picture"
        title="Change profile picture"
        className="relative shrink-0 rounded-full disabled:opacity-60"
      >
        <Avatar person={{ id: me.id, name: data.name, photo: me.photo }} size="lg" />
        <span className="absolute right-0 bottom-0 grid size-8 place-items-center rounded-full border-2 border-white bg-slate-800 text-white">
          <Camera className="size-4" aria-hidden="true" />
        </span>
      </button>
      {/* Beside the photo on a phone too, never under it (Aryan, 1 Dec). */}
      <div className="min-w-0 flex-1">
        <h1 className="text-[22px] sm:text-[24px] leading-tight font-semibold tracking-tight wrap-break-word text-slate-900">{data.name}</h1>
        <p className="text-sm text-ink-2">
          {me.roleLabel}
          {data.work.team && data.work.team !== me.roleLabel ? ` · ${data.work.team}` : ""}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-2">
          {/* No Upload photo button (Aryan, 1 Dec): the photo itself, with its camera, is the way. */}
          {action.busy && <span className="text-xs font-semibold text-ink-2">Saving…</span>}
          {me.photo && (
            <Button
              small
              variant="danger"
              disabled={action.busy}
              onClick={() =>
                action.run(async () => {
                  await api("/api/me/photo/remove", { body: {} });
                  await refresh();
                })
              }
            >
              Remove
            </Button>
          )}
          <span className="text-xs text-ink-2">JPG, PNG or WebP, up to 8 MB</span>
        </div>
        {action.problem && (
          <div className="mt-2">
            <Problem message={action.problem.message} />
          </div>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(event) => void pick(event.target.files?.[0])}
      />
    </section>
  );
}

function Input({
  label,
  error,
  value,
  onValue,
  ...more
}: {
  label: string;
  error?: string;
  value: string;
  onValue: (value: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <Field label={label} error={error}>
      {(props) => <input {...more} {...props} value={value} onChange={(event) => onValue(event.target.value)} className="field" />}
    </Field>
  );
}

function PhoneField({ label, error, value, onValue }: { label: string; error?: string; value: string; onValue: (value: string) => void }) {
  return (
    <Field label={label} error={error}>
      {(props) => <PhoneInput {...props} value={value} onValue={onValue} className="field" />}
    </Field>
  );
}

function SaveBar({ changed, busy, saved }: { changed: boolean; busy: boolean; saved: boolean }) {
  return (
    <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
      <span role="status" className="text-sm text-good">
        {saved && !changed ? "Saved" : ""}
      </span>
      <Button type="submit" variant="primary" disabled={!changed || busy}>
        {busy ? "Saving…" : "Save changes"}
      </Button>
    </div>
  );
}

function Personal({ saved, complete }: { saved: ProfilePersonal; complete: boolean }) {
  const queries = useQueryClient();
  const action = useAction();
  const [form, setForm] = useState(saved);
  const [base, setBase] = useState(saved);
  const [done, setDone] = useState(false);
  const set = (change: Partial<ProfilePersonal>) => setForm((now) => ({ ...now, ...change }));
  const changed = JSON.stringify(form) !== JSON.stringify(base);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    const ok = await action.run(async () => {
      await api("/api/me/profile/personal", { body: form });
      setBase(form);
      // The name is on many screens.
      await queries.invalidateQueries();
    });
    setDone(ok);
  }

  return (
    <Section
      title="Personal information"
      note={complete ? "Colleagues see your name. Your birth date is seen only by you, HR, the CEO and the Admin." : "Add your full name and birth date to complete your profile."}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Input label="First name" autoComplete="given-name" maxLength={60} required value={form.firstName} onValue={(firstName) => set({ firstName })} error={action.at("firstName")} />
          <Input label="Middle name (optional)" autoComplete="additional-name" maxLength={60} value={form.middleName ?? ""} onValue={(middleName) => set({ middleName: middleName || null })} error={action.at("middleName")} />
          <Input label="Last name" autoComplete="family-name" maxLength={60} required value={form.lastName} onValue={(lastName) => set({ lastName })} error={action.at("lastName")} />
          <Field label="Suffix (optional)" error={action.at("suffix")}>
            {(props) => (
              <select
                {...props}
                autoComplete="honorific-suffix"
                value={form.suffix ?? ""}
                onChange={(event) => set({ suffix: event.target.value || null })}
                className="field"
              >
                <option value="">None</option>
                {SUFFIXES.map((one) => (
                  <option key={one}>{one}</option>
                ))}
              </select>
            )}
          </Field>
          <Input label="Birth date" type="date" autoComplete="bday" required value={form.birthDate} onValue={(birthDate) => set({ birthDate })} error={action.at("birthDate")} />
        </div>
        <Problem message={action.general(["firstName", "middleName", "lastName", "suffix", "birthDate"])} />
        <SaveBar changed={changed} busy={action.busy} saved={done} />
      </form>
    </Section>
  );
}

function Contact({ saved }: { saved: ProfileContact }) {
  const queries = useQueryClient();
  const action = useAction();
  const [form, setForm] = useState(saved);
  const [base, setBase] = useState(saved);
  const [done, setDone] = useState(false);
  const emergency = useId();
  const changed = JSON.stringify(form) !== JSON.stringify(base);
  const field = (key: keyof ProfileContact) => ({
    value: form[key] ?? "",
    onValue: (value: string) => setForm((now) => ({ ...now, [key]: value || null })),
    error: action.at(key),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    const ok = await action.run(async () => {
      await api("/api/me/profile/contact", { body: form });
      setBase(form);
      await queries.invalidateQueries({ queryKey: PROFILE });
    });
    setDone(ok);
  }

  return (
    <Section title="Contact details" note="Seen only by you, HR, the CEO and the Admin. Your lead also sees your mobile number.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <PhoneField label="Mobile number" {...field("mobile")} />
          <Input label="Personal email" type="email" autoComplete="email" maxLength={200} {...field("personalEmail")} />
          <div className="min-w-0 sm:col-span-2">
            <AddressInput label="Home address" value={form.address ?? ""} onChange={(address) => setForm((now) => ({ ...now, address: address || null }))} />
          </div>
        </div>
        <div role="group" aria-labelledby={emergency} className="flex flex-col gap-3 border-t border-slate-100 pt-4">
          <h3 id={emergency} className="text-sm font-semibold text-ink">
            Emergency contact
          </h3>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Input label="Contact's name" autoComplete="off" maxLength={120} {...field("emergencyName")} />
            <PhoneField label="Contact's number" {...field("emergencyPhone")} />
            <Input label="Relationship" autoComplete="off" maxLength={60} {...field("emergencyRelation")} />
          </div>
        </div>
        <Problem
          message={action.general(["mobile", "personalEmail", "address", "emergencyName", "emergencyPhone", "emergencyRelation"])}
        />
        <SaveBar changed={changed} busy={action.busy} saved={done} />
      </form>
    </Section>
  );
}

function Work({ work }: { work: Profile["work"] }) {
  // Each fact on its own row with a small blue icon, a line between (Aryan, 1 Dec: "not that simple").
  const facts = [
    ["Login ID", work.loginId, AtSign],
    ...(work.mailbox ? ([["Emails go to", work.mailbox, Inbox]] as const) : []),
    ["Position", work.position, BriefcaseBusiness],
    ["Team", work.team, UsersRound],
    ["Reports to", work.reportsTo, UserRoundCheck],
    ["Employee ID", work.employeeCode, IdCard],
    ["Hired", work.hireDate ? dayLabel(work.hireDate) : null, CalendarDays],
  ] as const;
  return (
    <Section title="Work details" note="Set by HR and your administrator.">
      <dl className="-my-1 grid sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-1">
        {facts.map(([label, value, Icon]) => (
          <div key={label} className="flex min-w-0 items-center gap-3 border-b border-slate-100 py-2.5 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0 lg:[&:nth-last-child(2)]:border-b">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-tint text-brand">
              <Icon className="size-[17px]" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <dt className="text-xs text-ink-2">{label}</dt>
              <dd className={`mt-0.5 truncate text-sm font-medium ${value ? "text-ink" : "font-normal text-slate-400"}`} title={value ?? undefined}>
                {value ?? "Not set yet"}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </Section>
  );
}


const EMAIL_LABEL: Record<ProfileEmail["label"], string> = { personal: "Personal", work: "Work", other: "Other" };

/** Other emails they read (9 Dec): a sign-in email that has no mailbox yet asks for one. */
function OtherEmails({ emails, work }: { emails: ProfileEmail[]; work: Profile["work"] }) {
  const queries = useQueryClient();
  const action = useAction();
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState<ProfileEmail["label"]>("personal");

  async function refresh() {
    await Promise.all([queries.invalidateQueries({ queryKey: PROFILE }), queries.invalidateQueries({ queryKey: ME })]);
  }
  async function add(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      await api("/api/me/emails", { body: { email, label } });
      await refresh();
    });
    if (ok) setEmail("");
  }
  async function remove(id: number) {
    await action.run(async () => {
      await api(`/api/me/emails/${id}/remove`, { body: {} });
      await refresh();
    });
  }

  return (
    <Section
      title="Other email addresses"
      note={
        work.mailbox
          ? `You sign in with ${work.signInEmail}, but it has no inbox of its own yet. Its emails go to ${work.mailbox}. Add any other email addresses you use, personal or work.`
          : "Add any other email addresses you use, personal or work. Only you, HR, the CEO and the Admin can see them."
      }
    >
      {emails.length > 0 && (
        <ul className="-mt-1 mb-3 flex flex-col">
          {emails.map((one) => (
            <li key={one.id} className="flex min-h-11 items-center gap-3 border-b border-slate-100 last:border-b-0">
              <Mail className="size-4 shrink-0 text-brand" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm text-ink" title={one.email}>
                {one.email}
              </span>
              <span className="text-xs text-ink-2">{EMAIL_LABEL[one.label]}</span>
              <button
                type="button"
                onClick={() => void remove(one.id)}
                disabled={action.busy}
                className="min-h-11 rounded-md px-2 text-sm font-semibold text-brand-dark hover:underline disabled:opacity-50"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} noValidate className="flex flex-col gap-3">
        <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <Input label="Email address" type="email" autoComplete="email" maxLength={200} value={email} onValue={setEmail} error={action.at("email")} />
          <Field label="Type">
            {(props) => (
              <select {...props} value={label} onChange={(event) => setLabel(event.target.value as ProfileEmail["label"])} className="field">
                <option value="personal">Personal</option>
                <option value="work">Work</option>
                <option value="other">Other</option>
              </select>
            )}
          </Field>
        </div>
        <Problem message={action.general(["email"])} />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={!email.trim() || action.busy}>
            {action.busy ? "Adding…" : "Add email address"}
          </Button>
        </div>
      </form>
    </Section>
  );
}
