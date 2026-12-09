// The Contact Us page (/contact, Aryan 4 Dec): his reference design copied as it is, in our orange
// gradient, with rounded boxes in place of the design's underlined fields. Under it, the technology
// articles on a slider in the home page's blue (his second reference), and each article's own page (/articles/<slug>).
//
// For now the form is the look only (Aryan's choice, 4 Dec): Submit says thank you but the message
// is not sent or kept anywhere yet. The contact person's details are placeholders until he sends them.

import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Clock,
  Search,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import PhoneInput, { type Country, getCountryCallingCode } from "react-phone-number-input";
import flags from "react-phone-number-input/flags";
import { Link } from "react-router-dom";
import { type Article, ARTICLES } from "./articles-data";
import "./contact.css";

/** The companies at the left card's foot (Aryan, 4 Dec): white copies of the logos in
 *  public/companies, small for the web, in public/companies/web. */
const TRUSTED_BY = [
  { name: "Bishnoi Omniverse", logo: "/companies/web/bishnoi-omniverse-white.png" },
  { name: "2MG Inc.", logo: "/companies/web/2mg-inc-white.png" },
  { name: "GetMeds Philippines", logo: "/companies/web/getmeds-white.png" },
];

/** The left card's blurred orange blocks (Aryan's reference, 4 Dec): one row per line, top to bottom,
 *  one digit per block, 0 none to 9 full. They rise from the bottom right, with a lower block on the
 *  left and a pale gap between; the last rows run orange all the way across, so the white
 *  logos at the foot read on orange (Aryan, 4 Dec). */
const MOSAIC = [
  "00000000000000",
  "00000000000000",
  "00000000000000",
  "00000000000000",
  "00000000000000",
  "00000000013332",
  "00000000267765",
  "00000002589986",
  "00000003799998",
  "00000025899999",
  "22220024799999",
  "99997889999999",
  "99998999999999",
  "99999999999999",
];

/** Blocks across one row of MOSAIC. */
const MOSAIC_COLUMNS = 14;

/** Each column's colour: the left block a yellower orange, then a paler column, then the red-orange. */
const mosaicColour = (x: number) =>
  x <= 3 ? "#ff8c1a" : x === 4 ? "#ffb062" : "#f4531d";

/** The blocks seen through ribbed glass, as in the reference (Aryan, 4 Dec: "glassy"): each glass strip
 *  blurs what is behind it on its own and has a light edge, so the blocks break at every strip. */
function Mosaic() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-tr-[64px]"
    >
      <div
        className="absolute inset-0 grid"
        style={{
          gridTemplateColumns: `repeat(${MOSAIC_COLUMNS}, 1fr)`,
          gridTemplateRows: `repeat(${MOSAIC.length}, 1fr)`,
        }}
      >
        {MOSAIC.flatMap((row, y) =>
          [...row].map((digit, x) => (
            <span
              key={`${y}-${x}`}
              style={{
                background: mosaicColour(x),
                opacity: Number(digit) / 9,
              }}
            />
          )),
        )}
      </div>
      <div className="absolute inset-x-0 -top-16 -bottom-16 flex">
        {Array.from({ length: MOSAIC_COLUMNS }, (_, index) => (
          <span
            key={index}
            className="h-full flex-1 backdrop-blur-[6px]"
            style={{
              background:
                "linear-gradient(90deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.04) 30%, rgba(255,255,255,0) 60%, rgba(0,0,0,0.012) 100%)",
            }}
          />
        ))}
      </div>
    </div>
  );
}

const COMPANY_SIZES = [
  "1–10 people",
  "11–50 people",
  "51–200 people",
  "201–500 people",
  "501–1,000 people",
  "More than 1,000",
];

const SERVICES = [
  "Sales & CRM",
  "Orders & Dispatch",
  "Inventory",
  "Finance & Books",
  "HR & People",
  "Other",
];

const FONT = "font-[Poppins,sans-serif]";
const wrap = "mx-auto w-[min(1180px,calc(100%-32px))]";

/** Company size (Aryan, 4 Dec): our own small list under the box, as the country list, in place of
 *  the browser's big one. Grey "Company size*" until one is picked; arrows, Enter and Esc work. A
 *  see-through required box under it keeps the form asking for it before sending. */
function SizePicker({ field, cleared }: { field: string; cleared: number }) {
  const [size, setSize] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Each sent message clears it with the rest of the form.
  useEffect(() => {
    setSize("");
  }, [cleared]);

  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const pick = (one: string) => {
    setSize(one);
    setOpen(false);
    button.current?.focus();
  };
  const keys = (event: React.KeyboardEvent) => {
    if (!open && (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      setActive(Math.max(0, COMPANY_SIZES.indexOf(size)));
      setOpen(true);
    } else if (open && event.key === "ArrowDown") {
      event.preventDefault();
      setActive((at) => Math.min(COMPANY_SIZES.length - 1, at + 1));
    } else if (open && event.key === "ArrowUp") {
      event.preventDefault();
      setActive((at) => Math.max(0, at - 1));
    } else if (open && event.key === "Enter") {
      event.preventDefault();
      const one = COMPANY_SIZES[active];
      if (one) pick(one);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={`Company size${size ? `: ${size}` : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setActive(Math.max(0, COMPANY_SIZES.indexOf(size)));
          setOpen(!open);
        }}
        onKeyDown={keys}
        className={`${field} flex cursor-pointer items-center justify-between text-left ${open ? "border-[#f36b21] ring-4 ring-[#f36b21]/15" : ""}`}
      >
        <span className={size ? "text-[#14161a]" : "text-[#676879]"}>{size || "Company size*"}</span>
        <ChevronDown aria-hidden="true" className={`size-4.5 shrink-0 text-[#14161a] transition ${open ? "rotate-180" : ""}`} />
      </button>
      <input
        tabIndex={-1}
        aria-hidden="true"
        name="size"
        required
        value={size}
        onChange={() => undefined}
        onFocus={() => button.current?.focus()}
        className="pointer-events-none absolute bottom-0 left-1/2 size-px opacity-0"
      />
      {open && (
        <ul
          role="listbox"
          aria-label="Company size"
          className="absolute top-[calc(100%+6px)] right-0 left-0 z-50 overflow-hidden rounded-xl border border-[#e2e4e9] bg-[#ffffff] py-1 shadow-[0_18px_48px_-12px_rgba(20,22,26,0.28)]"
        >
          {COMPANY_SIZES.map((one, index) => (
            <li
              key={one}
              role="option"
              aria-selected={one === size}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(one)}
              className={`flex cursor-pointer items-center justify-between px-3.5 py-1.5 text-[13px] text-[#14161a] ${index === active ? "bg-[#fff3ea]" : ""}`}
            >
              {one}
              {one === size && <Check aria-hidden="true" className="size-3.5 text-[#f05a1c]" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A country's small flag (the library's own drawings, kept in our app). */
function FlagOf({ country, className = "h-[14px] w-[21px]" }: { country?: Country; className?: string }) {
  const Flag = country ? flags[country] : undefined;
  return (
    <span className={`inline-block shrink-0 overflow-hidden rounded-[2px] bg-[#e6e8ec] [&_svg]:size-full ${className}`}>
      {Flag && <Flag title="" />}
    </span>
  );
}

/** The phone's country box (Aryan, 4 Dec): the flag, the code and an arrow in the grey box; a click
 *  opens our own list right under the phone box, with a search bar and each country's flag, name and
 *  code. Type to narrow it (a name, "+63" or "PH"), arrows and Enter to pick, Esc or a click outside
 *  to close. */
function CountryBox({ value, onChange, options, disabled }: CountrySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const countries = options.filter((option): option is { value: Country; label: string } => !!option.value && !option.divider);
  const words = query.trim().toLowerCase().replace(/^\+/, "");
  const shown = words
    ? countries.filter(
        (one) =>
          one.label.toLowerCase().includes(words) ||
          getCountryCallingCode(one.value).startsWith(words) ||
          one.value.toLowerCase() === words,
      )
    : countries;

  const show = () => {
    setQuery("");
    setActive(Math.max(0, countries.findIndex((one) => one.value === value)));
    setOpen(true);
  };
  const pick = (country: Country) => {
    onChange(country);
    setOpen(false);
  };

  // A click anywhere outside closes the list.
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  // Scrolls the list only, never the page (scrollIntoView would move the page too): on opening, the
  // picked country in the middle; after that, the highlighted one kept in sight.
  const scrollList = (centre: boolean) => {
    const pane = list.current;
    const row = pane?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!pane || !row) return;
    if (centre) pane.scrollTop = row.offsetTop - pane.clientHeight / 2 + row.offsetHeight / 2;
    else if (row.offsetTop < pane.scrollTop) pane.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > pane.scrollTop + pane.clientHeight)
      pane.scrollTop = row.offsetTop + row.offsetHeight - pane.clientHeight;
  };
  useEffect(() => {
    if (open) scrollList(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the list opens
  }, [open]);
  useEffect(() => {
    if (open) scrollList(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the highlight moves
  }, [active]);

  const keys = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((at) => Math.min(shown.length - 1, at + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((at) => Math.max(0, at - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const one = shown[active];
      if (one) pick(one.value);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <span ref={box} className="relative flex shrink-0">
      <button
        type="button"
        disabled={disabled}
        aria-label={`Country: ${countries.find((one) => one.value === value)?.label ?? "none"}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
        className="flex items-center gap-2 rounded-l-lg border-r border-[#c5c7d0] bg-[#f5f6f8] pr-2.5 pl-3.5 outline-none! transition hover:bg-[#eef0f3]"
      >
        <FlagOf country={value} />
        <span className="text-[15px] text-[#14161a] tabular-nums">{value ? `+${getCountryCallingCode(value)}` : "+"}</span>
        <ChevronDown aria-hidden="true" className={`size-3.5 text-[#676879] transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute top-[calc(100%+8px)] left-[-1px] z-50 w-[min(340px,calc(100vw-48px))] overflow-hidden rounded-xl border border-[#e2e4e9] bg-[#ffffff] shadow-[0_18px_48px_-12px_rgba(20,22,26,0.28)]">
          <label className="flex items-center gap-2 border-b border-[#eef0f3] px-3.5">
            <Search aria-hidden="true" className="size-4 shrink-0 text-[#676879]" />
            <input
              autoFocus
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={keys}
              placeholder="Search country or code"
              aria-label="Search country or code"
              className="min-w-0 flex-1 bg-transparent py-3 text-[14px] text-[#14161a] outline-none! placeholder:text-[#9aa0a8]"
            />
          </label>
          <ul ref={list} role="listbox" aria-label="Countries" className="relative max-h-[280px] overflow-y-auto py-1.5">
            {shown.map((one, index) => {
              const chosen = one.value === value;
              return (
                <li
                  key={one.value}
                  data-index={index}
                  role="option"
                  aria-selected={chosen}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(one.value)}
                  className={`flex cursor-pointer items-center gap-3 px-3.5 py-2 text-[14px] text-[#14161a] ${index === active ? "bg-[#fff3ea]" : ""}`}
                >
                  <FlagOf country={one.value} />
                  <span className="min-w-0 flex-1 truncate">{one.label}</span>
                  <span className="text-[#676879] tabular-nums">+{getCountryCallingCode(one.value)}</span>
                  {chosen ? <Check aria-hidden="true" className="size-4 text-[#f05a1c]" /> : <span className="size-4" />}
                </li>
              );
            })}
            {shown.length === 0 && <li className="px-3.5 py-6 text-center text-[14px] text-[#676879]">No country matches "{query}"</li>}
          </ul>
        </div>
      )}
    </span>
  );
}

type CountrySelectProps = {
  value?: Country;
  onChange: (value?: Country) => void;
  options: { value?: Country; label: string; divider?: boolean }[];
  disabled?: boolean;
};

/** The form: two columns on a wide screen, the orange card on the left and the dark form on the right. */
function ContactPanel() {
  const [chosen, setChosen] = useState<string[]>([]);
  const [sentBy, setSentBy] = useState<string | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const nameBox = useRef<HTMLInputElement>(null);
  const [phone, setPhone] = useState<string | undefined>();

  const toggle = (service: string) =>
    setChosen((now) =>
      now.includes(service)
        ? now.filter((one) => one !== service)
        : [...now, service],
    );

  // The look only for now: nothing is sent or kept (see the note at the top). The "Message sent"
  // window opens and the form clears behind it, ready for another.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const first = String(new FormData(form).get("first") ?? "").trim();
    setSentBy(first || "there");
    form.reset();
    setChosen([]);
    setPhone(undefined);
    setSentCount((n) => n + 1);
  };

  // White boxes with the hint inside, as Aryan's reference (4 Dec); the label stays for screen readers.
  // bg-[#ffffff], not bg-white, so the app's dark mode leaves them white. outline-none!: the app's
  // blue focus outline (styles.css) would win over a plain outline-none; the orange border is the mark.
  const field =
    "w-full rounded-lg border border-[#c5c7d0] bg-[#ffffff] px-4 py-3 text-[15px] text-[#14161a] placeholder:text-[#676879] transition outline-none! hover:border-[#8a8d99] focus:border-[#f36b21] focus:ring-4 focus:ring-[#f36b21]/15";

  return (
    <div className="grid bg-[#ffffff] lg:min-h-[min(calc(100dvh-66px),760px)] lg:grid-cols-[1.12fr_0.88fr]">
      {/* The left card (Aryan's reference, 4 Dec): white, blurred orange blocks rising from the bottom
          under frosted stripes, the big two-colour title with its tilted pill; only its top-right
          corner rounded. bg-[#ffffff], not bg-white, so the app's dark mode leaves it white. */}
      <div className="relative isolate flex min-h-[620px] min-w-0 flex-col rounded-tr-[64px] bg-[#ffffff] px-[clamp(1.5rem,5vw,5rem)] pt-[clamp(1.5rem,3vw,2.25rem)] pb-[clamp(1.5rem,3vw,2.5rem)] text-[#14161a]">
        <Mosaic />

        <p className="relative text-[15px] leading-none font-medium">Get in touch</p>

        {/* One box as wide as the title, so the pill's right end lines up under the end of the title at
            every width (Aryan, 4 Dec). */}
        <div className="relative mt-[clamp(1.75rem,4.5vw,3.5rem)] self-start pb-[3.6rem]">
          <h1 className="text-[clamp(2.4rem,4.8vw,4rem)] leading-[1.05] font-medium tracking-[-0.03em]">
            Every project
            <br />
            <span className="text-[#f05a1c]">starts with a plan.</span>
          </h1>
          {/* Clear glass, as Aryan's reference (4 Dec): it sits over the end of the title and blurs it, a
            bright top edge, a soft grey bottom, and an edge that turns orange toward the arrow. The
            outer layer is the edge (1.5px of gradient), the inner one the glass. */}
          <button
            type="button"
            onClick={() => nameBox.current?.focus()}
            className="group absolute right-0 bottom-0 rounded-full p-[1.5px] shadow-[0_8px_22px_-8px_rgba(20,22,26,0.28),0_6px_18px_-6px_rgba(242,86,27,0.35)] transition hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f05a1c]"
            style={{
              background:
                "linear-gradient(90deg, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.85) 55%, rgba(243,107,33,0.85) 100%)",
            }}
          >
            <span
              className="flex items-center gap-3 rounded-full py-1 pr-1 pl-4 text-[13px] text-[#14161a] backdrop-blur-[3px] backdrop-saturate-150"
              style={{
                background:
                  "linear-gradient(180deg, rgba(255,255,255,0.42) 0%, rgba(246,246,248,0.26) 55%, rgba(220,221,226,0.38) 100%)",
                boxShadow:
                  "inset 0 1px 1px rgba(255,255,255,1), inset 0 -2px 4px rgba(20,22,26,0.07)",
              }}
            >
              Send a message
              <span className="grid size-8 place-items-center rounded-full bg-[#f05a1c] text-[#ffffff] shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_0_0_2px_rgba(255,255,255,0.55)]">
                <ArrowRight className="size-4" />
              </span>
            </span>
          </button>
        </div>

        <p className="relative mt-[clamp(2.5rem,7vw,5rem)] max-w-[440px] text-[clamp(1.05rem,1.5vw,1.25rem)] leading-[1.45]">
          {/* In place of a named person (Aryan, 4 Dec), as the reference's "Our guide to fixing your ...". */}
          <span className="font-medium">Have a question?</span> <span className="text-[#14161a]/60">Talk to our team</span>
          <br />
          <span className="text-[#f05a1c]">about a demo, pricing or getting started.</span>
        </p>

        {/* Trusted by these companies (Aryan, 4 Dec), in white over the orange. */}
        <div className="relative mt-auto pt-14 [text-shadow:0_1px_4px_rgba(160,50,5,0.18)]">
          <p className="text-[15px] font-medium text-[#ffffff]">Trusted by these companies</p>
          <ul className="mt-4 flex flex-wrap items-center gap-x-[clamp(1.5rem,3.5vw,3rem)] gap-y-4">
            {TRUSTED_BY.map((company) => (
              <li key={company.name}>
                <img
                  src={company.logo}
                  alt={company.name}
                  className="h-[clamp(48px,5.4vw,70px)] w-auto"
                />
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* The right side: the form on white (Aryan, 4 Dec). bg-[#ffffff], not bg-white: the app's dark
          mode turns .bg-white dark (styles.css), and this side stays white. */}
      <div className="min-w-0 bg-[#ffffff] px-[clamp(1.5rem,5vw,5rem)] py-[clamp(1.5rem,4vw,3.5rem)] text-[#14161a]">
        <h2 className="text-[clamp(1.9rem,3.2vw,2.4rem)] leading-[1.12] font-medium tracking-[-0.025em]">
          <span className="text-[#14161a]/45">What services</span>
          <br />
          we can support you with?
        </h2>

          <form className="mt-7" onSubmit={submit}>
            <fieldset>
              <legend className="text-[13px] font-medium text-[#2a2e35]">
                I'm interested in
              </legend>
              <div className="mt-3 flex flex-wrap gap-2.5">
                {SERVICES.map((service) => {
                  const on = chosen.includes(service);
                  return (
                    <button
                      key={service}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(service)}
                      className={`rounded-md border px-3 py-2 text-[13px] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21] ${
                        on
                          ? "border-[#f36b21] bg-[#f36b21] text-[#ffffff]"
                          : "border-[#14161a]/60 text-[#14161a] hover:border-[#14161a] hover:bg-[#14161a]/5"
                      }`}
                    >
                      {service}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="mt-6 grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label>
                  <span className="sr-only">First name</span>
                  <input
                    ref={nameBox}
                    name="first"
                    required
                    autoComplete="given-name"
                    placeholder="First name*"
                    className={field}
                  />
                </label>
                <label>
                  <span className="sr-only">Last name</span>
                  <input
                    name="last"
                    required
                    autoComplete="family-name"
                    placeholder="Last name*"
                    className={field}
                  />
                </label>
              </div>
              <label>
                <span className="sr-only">Work email</span>
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Work email*"
                  className={field}
                />
              </label>
              {/* The phone for any country (react-phone-number-input, Aryan 4 Dec): the Philippines first,
                  formatted as it is typed, digits only (letters are not taken). */}
              <div className="relative flex rounded-lg border border-[#c5c7d0] bg-[#ffffff] transition focus-within:border-[#f36b21] focus-within:ring-4 focus-within:ring-[#f36b21]/15 hover:border-[#8a8d99]">
                <PhoneInput
                  defaultCountry="PH"
                  addInternationalOption={false}
                  countrySelectComponent={CountryBox}
                  value={phone}
                  onChange={setPhone}
                  placeholder="Phone number"
                  className="flex min-w-0 flex-1"
                  numberInputProps={{
                    "aria-label": "Phone number",
                    autoComplete: "tel-national",
                    className:
                      "min-w-0 flex-1 bg-transparent px-4 py-3 text-[15px] text-[#14161a] outline-none! placeholder:text-[#676879]",
                  }}
                />
                {/* The whole number with its country code, for when the form is sent. */}
                <input type="hidden" name="phone" value={phone ?? ""} />
              </div>
              <div className="grid gap-3 sm:grid-cols-[1.35fr_1fr]">
                <label>
                  <span className="sr-only">Company name</span>
                  <input
                    name="company"
                    required
                    autoComplete="organization"
                    placeholder="Company name*"
                    className={field}
                  />
                </label>
                <SizePicker field={field} cleared={sentCount} />
              </div>
              <label>
                <span className="sr-only">Message</span>
                <textarea
                  name="message"
                  rows={4}
                  placeholder="Tell us more about your team and what work you'd like to manage with Bishnoi One"
                  className={`${field} resize-y leading-[1.5]`}
                />
              </label>
            </div>

            <button
              type="submit"
              className="mt-7 h-12 w-full rounded-xl text-[14px] font-medium text-[#ffffff] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]"
              style={{
                background:
                  "linear-gradient(115deg, #e2551a 0%, #f36b21 48%, #f9a03f 100%)",
              }}
            >
              Submit
            </button>
          </form>
      </div>

      {sentBy && (
        <SentWindow
          name={sentBy}
          onClose={() => setSentBy(null)}
          onAnother={() => {
            setSentBy(null);
            nameBox.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/** "Message sent" (Aryan, 4 Dec): a window over the dimmed page with an animated check (contact.css).
 *  Done, Esc or a click outside closes it; the page stays still behind it while it is open. */
function SentWindow({ name, onClose, onAnother }: { name: string; onClose: () => void; onAnother: () => void }) {
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    done.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("keydown", keys);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[300] grid place-items-center p-4 font-[Poppins,sans-serif]">
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        className="sent-backdrop absolute inset-0 cursor-default bg-[#14161a]/45 backdrop-blur-[3px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sent-title"
        aria-describedby="sent-words"
        className="sent-window relative w-[min(500px,100%)] rounded-[20px] bg-[#ffffff] p-6 text-[#14161a] shadow-[0_30px_80px_-20px_rgba(20,22,26,0.5)]"
      >
        {/* Landscape (Aryan, 5 Dec): the check on the left, the words beside it, the buttons under
            them side by side. */}
        <div className="flex items-start gap-5">
          <div className="relative grid size-14 shrink-0 place-items-center" aria-hidden="true">
            <span className="sent-ring absolute inset-0 rounded-full bg-[#f36b21]/30" />
            <span className="sent-badge relative grid size-14 place-items-center rounded-full bg-[#fff1e8]">
              <svg viewBox="0 0 56 56" className="size-10">
                <circle className="sent-circle" cx="28" cy="28" r="25" fill="#f36b21" stroke="#f36b21" strokeWidth="3" transform="rotate(-90 28 28)" />
                <path className="sent-check" d="M17 29 L25 37 L40 21" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
          <div className="sent-words min-w-0 flex-1 pt-1">
            <h2 id="sent-title" className="text-[19px] font-medium tracking-[-0.015em]">
              Message sent
            </h2>
            <p id="sent-words" className="mt-1 text-[14px] leading-relaxed text-[#5f6672]">
              Thank you, {name}. We have your message and will get back to you soon.
            </p>
          </div>
        </div>
        <div className="sent-words mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onAnother}
            className="h-10 rounded-lg px-4 text-[13px] font-medium text-[#c4500f] transition outline-none! hover:bg-[#fff3ea] focus-visible:ring-4 focus-visible:ring-[#f36b21]/20"
          >
            Send another message
          </button>
          <button
            ref={done}
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg px-6 text-[13px] font-medium text-[#ffffff] transition outline-none! hover:brightness-110 focus-visible:ring-4 focus-visible:ring-[#f36b21]/30"
            style={{ background: "linear-gradient(115deg, #e2551a 0%, #f36b21 48%, #f9a03f 100%)" }}
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** One slide: words on the left, the picture on the right (stacked on a phone). */
function ArticleCard({ article }: { article: Article }) {
  const link = `/articles/${article.slug}`;
  const readLink = (
    <Link
      to={link}
      aria-label={`Read the article: ${article.title}`}
      className="self-start border-b border-[#14161a] pb-0.5 text-[14px] text-[#14161a] transition hover:border-[#f36b21] hover:text-[#c4500f]"
    >
      Read the article
    </Link>
  );
  return (
    <article className="grid h-full grid-rows-[170px_1fr] gap-2 rounded-[16px] bg-white p-2 shadow-[0_18px_40px_-24px_rgba(40,50,120,0.45)] sm:grid-cols-2 sm:grid-rows-1">
      <div className="order-2 flex min-h-[220px] flex-col px-4 py-4 sm:order-1 sm:min-h-0 sm:px-4 sm:py-3">
        {article.look === "quote" ? (
          <>
            <span
              aria-hidden="true"
              className="font-serif text-[68px] leading-[0.8] font-black text-[#14161a]"
            >
              &ldquo;
            </span>
            <p className="mt-auto text-[clamp(1rem,1.3vw,1.15rem)] leading-[1.4] text-[#14161a]">
              {article.big}
            </p>
            <p className="mt-3 text-[13px] text-[#3c4047]">- {article.under}</p>
          </>
        ) : (
          <>
            <span className="self-start rounded-md bg-[#eef0ff] px-3 py-1.5 text-[13px] text-[#14161a]">
              {article.tag}
            </span>
            {article.look === "number" ? (
              <>
                <p className="mt-auto text-[clamp(2.3rem,3.8vw,3.2rem)] leading-none font-medium tracking-[-0.03em] text-[#14161a]">
                  {article.big}
                </p>
                <p className="mt-2.5 text-[14px] leading-snug text-[#3c4047]">
                  {article.under}
                </p>
              </>
            ) : (
              <p className="mt-auto text-[clamp(1.1rem,1.5vw,1.3rem)] leading-[1.25] font-medium tracking-[-0.01em] text-[#14161a]">
                {article.title}
              </p>
            )}
            <div className="mt-4">{readLink}</div>
          </>
        )}
        {article.look === "quote" && <div className="mt-3.5">{readLink}</div>}
      </div>
      <div className="relative order-1 overflow-hidden rounded-[11px] sm:order-2">
        <img
          src={article.picture}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-cover transition duration-500 hover:scale-[1.03]"
        />
        <span className="absolute bottom-3 left-3 rounded-md bg-white/80 px-2.5 py-0.5 text-[13px] text-[#14161a] backdrop-blur-sm">
          {article.chip}
        </span>
      </div>
    </article>
  );
}

/** The articles slider, on the home page's blue (Aryan, 4 Dec): swipe or use the arrows (no dots or "1 of 7", Aryan 4 Dec). */
function ArticlesSlider() {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);

  const step = () => {
    const box = track.current;
    const first = box?.querySelector<HTMLElement>("[data-slide]");
    return first ? first.offsetWidth + 20 : 600;
  };
  const go = (index: number) => {
    const box = track.current;
    if (!box) return;
    const target = Math.max(0, Math.min(ARTICLES.length - 1, index));
    box.scrollTo({ left: target * step(), behavior: "smooth" });
  };

  useEffect(() => {
    const box = track.current;
    if (!box) return;
    const follow = () =>
      setAt(
        Math.max(
          0,
          Math.min(ARTICLES.length - 1, Math.round(box.scrollLeft / step())),
        ),
      );
    box.addEventListener("scroll", follow, { passive: true });
    return () => box.removeEventListener("scroll", follow);
  }, []);

  // Each slide snaps to the page's left edge; the right padding lets the last one get there too.
  const edge = "max(16px, calc((100% - 1180px) / 2))";
  const card = "min(520px, 86vw)";
  const arrow =
    "grid size-10 place-items-center rounded-full border text-[#16181d] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21] disabled:cursor-default";

  return (
    <section
      id="articles"
      aria-labelledby="articles-title"
      className={`py-[clamp(3rem,6vw,4.5rem)] ${FONT}`}
      style={{
        background: "linear-gradient(160deg, #d3d8ff 0%, #c9cfff 100%)",
      }}
    >
      <div className={`${wrap} flex items-end justify-between gap-6`}>
        <h2
          id="articles-title"
          className="text-[clamp(1.5rem,2.6vw,2.1rem)] leading-[1.12] font-medium tracking-[-0.03em] text-[#16181d]"
        >
          Articles about technology
          <br />
          <span className="text-[#16181d]/55">from the Bishnoi One team</span>
        </h2>
        <div className="flex shrink-0 gap-3">
          <button
            type="button"
            aria-label="Previous article"
            disabled={at === 0}
            onClick={() => go(at - 1)}
            className={`${arrow} border-[#16181d]/70 hover:bg-white/60 disabled:border-[#16181d]/20 disabled:text-[#16181d]/30 disabled:hover:bg-transparent`}
          >
            <ChevronLeft className="size-4.5" />
          </button>
          <button
            type="button"
            aria-label="Next article"
            disabled={at === ARTICLES.length - 1}
            onClick={() => go(at + 1)}
            className={`${arrow} border-[#16181d]/70 hover:bg-white/60 disabled:border-[#16181d]/20 disabled:text-[#16181d]/30 disabled:hover:bg-transparent`}
          >
            <ChevronRight className="size-4.5" />
          </button>
        </div>
      </div>

      <div
        ref={track}
        tabIndex={0}
        aria-label="Articles"
        className="mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto [scrollbar-width:none] focus-visible:outline-none [&::-webkit-scrollbar]:hidden"
        style={{
          paddingLeft: edge,
          scrollPaddingLeft: edge,
          paddingRight: `calc(100% - ${card} - ${edge})`,
        }}
      >
        {ARTICLES.map((article, index) => (
          <div
            key={article.slug}
            data-slide
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${ARTICLES.length}`}
            className="flex-none snap-start sm:h-[272px]"
            style={{ width: card }}
          >
            <ArticleCard article={article} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** /contact: the form edge to edge, then the blue articles slider. */
export function ContactPage() {
  return (
    <div className={FONT}>
      {/* Edge to edge, straight under the navbar (Aryan, 4 Dec). */}
      <section aria-label="Contact us">
        <ContactPanel />
      </section>
      <ArticlesSlider />
    </div>
  );
}

/** /articles/<slug>: one article, light, with the others under it. */
export function ArticleView({ article }: { article: Article }) {
  const others = ARTICLES.filter((one) => one.slug !== article.slug).slice(
    0,
    3,
  );
  return (
    <div
      className={`bg-white pb-[clamp(4rem,8vw,6rem)] text-[#14161a] ${FONT}`}
    >
      <article className="mx-auto w-[min(780px,calc(100%-32px))] pt-[clamp(2.5rem,6vw,4.5rem)]">
        <Link
          to="/contact#articles"
          className="inline-flex items-center gap-2 text-[14px] text-[#5f6672] transition hover:text-[#c4500f]"
        >
          <ArrowLeft className="size-4" /> All articles
        </Link>
        <div className="mt-8 flex flex-wrap items-center gap-3 text-[14px] text-[#5f6672]">
          <span className="rounded-md bg-[#fff1e8] px-3 py-1.5 text-[#c4500f]">
            {article.tag}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-4" /> {article.minutes} min read
          </span>
        </div>
        <h1 className="mt-5 text-[clamp(2rem,4.4vw,3.2rem)] leading-[1.1] font-medium tracking-[-0.03em]">
          {article.title}
        </h1>
        <p className="mt-5 text-[clamp(1.05rem,1.4vw,1.25rem)] leading-[1.6] text-[#4a505a]">
          {article.summary}
        </p>
        <div className="relative mt-9 aspect-[16/9] overflow-hidden rounded-[20px] bg-[#f6f5f3]">
          <img
            src={article.picture}
            alt=""
            className="absolute inset-0 size-full object-cover"
          />
        </div>
        <div className="mt-10 grid gap-6 text-[17px] leading-[1.75] text-[#2a2e35]">
          {article.body.map((paragraph) => (
            <p key={paragraph.slice(0, 40)}>{paragraph}</p>
          ))}
        </div>
        <div
          className="mt-12 rounded-[20px] p-[2px]"
          style={{
            background:
              "linear-gradient(115deg, #e2551a 0%, #f36b21 48%, #f9a03f 100%)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] bg-white px-6 py-5">
            <p className="text-[17px]">Want to see this in your own company?</p>
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 rounded-full bg-[#f36b21] px-6 py-3 text-[15px] font-medium text-white transition hover:bg-[#e05a12]"
            >
              Talk to us <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </article>

      <section
        aria-labelledby="more-articles"
        className="mx-auto mt-20 w-[min(1180px,calc(100%-32px))]"
      >
        <h2
          id="more-articles"
          className="text-[clamp(1.5rem,2.6vw,2rem)] font-medium tracking-[-0.03em]"
        >
          More articles
        </h2>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {others.map((one) => (
            <Link
              key={one.slug}
              to={`/articles/${one.slug}`}
              className="group rounded-[20px] bg-[#f6f5f3] p-2.5 transition hover:bg-[#f1efec]"
            >
              <div className="relative aspect-[16/10] overflow-hidden rounded-[14px]">
                <img
                  src={one.picture}
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <div className="px-3 pt-4 pb-3">
                <span className="text-[13px] text-[#c4500f]">{one.tag}</span>
                <p className="mt-1.5 text-[18px] leading-snug">{one.title}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
