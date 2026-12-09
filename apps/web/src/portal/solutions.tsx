// The Solutions pages (Aryan, 3 Dec: "detailed, like monday.com, clean and modern"): /solutions lists
// them all, /solutions/<slug> is one. Each page: a big centred title over a sample board, the systems
// it uses, the challenge (one paragraph), what gets in the way, three feature blocks with a picture
// each, the steps, the result (one paragraph), what you gain, questions, the others in its group and a
// closing banner. Words: solutions-data.ts and
// solutions-more.ts.

import { ArrowRight, Building2, Check, ChevronDown, CircleAlert, Layers, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { ALL_SYSTEMS } from "../workspaces";
import { heroLogo } from "./hero-logos";
import { systemLink } from "./systems-data";
import { type Solution, type SolutionGroup, SOLUTION_GROUPS, SOLUTIONS, solutionLink, solutionsIn } from "./solutions-data";
import { COMMON_FAQS, MORE, type More, type Row, STATUS_LOOK } from "./solutions-more";

export const wrap = "mx-auto w-[min(1180px,calc(100%-32px))]";
export const BUTTON =
  "inline-flex items-center gap-2 rounded-full bg-[#f36b21] px-7 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(243,107,33,0.7)] transition hover:bg-[#e05a12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]";
export const BUTTON_PLAIN =
  "inline-flex items-center gap-2 rounded-full border border-[#d9dce1] bg-white px-7 py-3.5 text-[15px] font-semibold text-[#1f2733] transition hover:border-[#1f2733] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]";
export const H2 = "text-[clamp(1.9rem,3.4vw,2.75rem)] leading-[1.12] font-medium tracking-[-0.035em] text-[#16181d]";
export const LEAD = "text-[clamp(1rem,0.9rem+0.35vw,1.2rem)] leading-[1.6] text-[#5f6672]";
export const SECTION = "pt-[clamp(4rem,9vw,7rem)]";

const GROUP_ICON: Record<SolutionGroup, typeof Building2> = { industry: Building2, team: Users, size: Layers };
const groupLabel = (id: SolutionGroup) => SOLUTION_GROUPS.find((one) => one.id === id)?.label ?? "";
const systemsOf = (one: Solution) =>
  one.systems.map((key) => ALL_SYSTEMS.find((system) => system.key === key)).filter((system) => system !== undefined);

/** A board's status, as a full coloured pill. */
function Pill({ row }: { row: Row }) {
  return (
    <span className={`inline-flex min-w-[92px] justify-center rounded-md px-2.5 py-1 text-[12px] font-semibold ${STATUS_LOOK[row.status]}`}>
      {row.pill}
    </span>
  );
}

/** The hero's picture: a board of sample rows in a window, on the page's soft colour. */
function Board({ more, one }: { more: More; one: Solution }) {
  const logos = systemsOf(one).slice(0, 4);
  return (
    <div className="relative mx-auto mt-14 max-w-[1040px]">
      <div aria-hidden="true" className="absolute inset-x-[-4%] top-[8%] bottom-[-6%] rounded-[40px]" style={{ background: more.tint.soft }} />
      <figure className="relative overflow-hidden rounded-[20px] border border-[#e6e8ec] bg-white shadow-[0_30px_80px_-30px_rgba(20,30,50,0.35)]">
        {/* The window's bar. */}
        <div className="flex items-center gap-2 border-b border-[#eef0f3] px-5 py-3">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
          <span className="ml-3 flex items-center gap-2 text-[13px] font-medium text-[#5f6672]">
            <img src="/brand/bishnoi-one-mark.png" alt="" className="size-4" /> Bishnoi One
          </span>
          <span className="ml-auto hidden items-center -space-x-1.5 sm:flex">
            {logos.map((system) => (
              <img key={system.key} src={heroLogo(system.key)} alt="" className="size-6 rounded-full bg-white object-contain p-0.5 ring-2 ring-white" />
            ))}
          </span>
        </div>
        <div className="p-[clamp(1rem,3vw,2rem)]">
          <div className="flex items-center gap-2">
            <span className="h-5 w-1.5 rounded-full" style={{ background: more.tint.strong }} />
            <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-[#16181d]">{more.board.title}</h3>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] border-separate border-spacing-y-1.5 text-left text-[14px]">
              <thead>
                <tr className="text-[12px] text-[#8a909a]">
                  {more.board.columns.map((column, i) => (
                    <th key={column} scope="col" className={`px-3 pb-1 font-medium ${i === 2 ? "text-center" : ""}`}>
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {more.board.rows.map((row) => (
                  <tr key={row.label} className="bg-[#f7f8fa]">
                    <td className="rounded-l-lg border-l-4 px-3 py-2.5 font-medium text-[#1f2733]" style={{ borderColor: more.tint.strong }}>
                      {row.label}
                    </td>
                    <td className="px-3 py-2.5 text-[#5f6672]">{row.meta}</td>
                    <td className="rounded-r-lg px-3 py-2 text-center">
                      <Pill row={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </figure>
      <p className="relative mt-4 text-center text-[12px] text-[#8a909a]">Sample data, for illustration.</p>
    </div>
  );
}

/** A feature's picture: a small card of rows on the page's soft colour. */
function FeatureCard({ card, tint }: { card: More["features"][number]["card"]; tint: More["tint"] }) {
  return (
    <div className="rounded-[28px] p-[clamp(1.25rem,4vw,3rem)]" style={{ background: tint.soft }}>
      <div className="rounded-2xl border border-[#e6e8ec] bg-white p-5 shadow-[0_20px_50px_-25px_rgba(20,30,50,0.35)]">
        <p className="text-[15px] font-semibold text-[#16181d]">{card.title}</p>
        <ul className="mt-4 grid gap-2">
          {card.rows.map((row) => (
            <li key={row.label} className="flex items-center justify-between gap-3 rounded-xl bg-[#f7f8fa] px-3.5 py-3">
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-medium text-[#1f2733]">{row.label}</span>
                <span className="block truncate text-[12.5px] text-[#8a909a]">{row.meta}</span>
              </span>
              <Pill row={row} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** A solution as a card: its name, line, the systems it uses and a link. */
export function SolutionCard({ one }: { one: Solution }) {
  const tint = MORE[one.slug]?.tint;
  return (
    <Link
      to={solutionLink(one)}
      className="group flex flex-col justify-between gap-8 rounded-[24px] border border-[#eceef1] bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-[0_20px_50px_-25px_rgba(20,30,50,0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]"
    >
      <span>
        <span className="flex -space-x-1.5">
          {systemsOf(one)
            .slice(0, 4)
            .map((system) => (
              <img
                key={system.key}
                src={heroLogo(system.key)}
                alt=""
                className="size-9 rounded-full object-contain p-1 ring-2 ring-white"
                style={{ background: tint?.soft ?? "#f4f5f7" }}
              />
            ))}
        </span>
        <span className="mt-5 block text-[19px] font-semibold tracking-[-0.02em] text-[#16181d]">{one.label}</span>
        <span className="mt-1 block text-[14.5px] text-[#5f6672]">{one.short}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#c2410c]">
        Learn more <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
      </span>
    </Link>
  );
}

/** The closing banner. */
export function Closing() {
  return (
    <section aria-labelledby="solutions-start" className={`${SECTION} pb-[clamp(3rem,7vw,5rem)]`}>
      <div
        className={`${wrap} relative overflow-hidden rounded-[32px] px-[clamp(1.5rem,6vw,5rem)] py-[clamp(3rem,7vw,5rem)] text-center text-white`}
        style={{ background: "linear-gradient(135deg, #ff7a1a 0%, #f2541b 45%, #d9366f 100%)" }}
      >
        <div aria-hidden="true" className="absolute -top-24 -right-16 size-72 rounded-full bg-white/10" />
        <div aria-hidden="true" className="absolute -bottom-28 -left-20 size-80 rounded-full bg-white/10" />
        <h2 id="solutions-start" className="relative mx-auto max-w-[18ch] text-[clamp(2rem,4vw,3.2rem)] leading-[1.08] font-medium tracking-[-0.035em]">
          One login. Every system. Your whole company.
        </h2>
        <p className="relative mx-auto mt-4 max-w-[48ch] text-[clamp(1rem,0.9rem+0.3vw,1.15rem)] text-white/85">
          Set Bishnoi One up in an afternoon and bring every desk onto the same records.
        </p>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <Link
            to="/signup"
            className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-[15px] font-semibold text-[#c2410c] transition hover:bg-[#fff1e8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Get started <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <Link
            to="/signin"
            className="inline-flex items-center gap-2 rounded-full border border-white/50 px-7 py-3.5 text-[15px] font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Sign in
          </Link>
        </div>
      </div>
    </section>
  );
}

/** /solutions: every solution, in its three groups. */
export function SolutionsIndex() {
  return (
    <div className="text-[#1f2733]">
      <section className={`${wrap} pt-[clamp(3rem,8vw,6rem)] text-center`}>
        <span className="inline-flex rounded-full bg-[#fff1e8] px-4 py-1.5 text-[13px] font-semibold text-[#c2410c]">Solutions</span>
        <h1 className="mx-auto mt-6 max-w-[16ch] text-[clamp(2.6rem,6vw,4.6rem)] leading-[1.02] font-medium tracking-[-0.045em] text-[#16181d]">
          Bishnoi One for <span className="text-[#f36b21]">the way you work</span>
        </h1>
        <p className={`mx-auto mt-6 max-w-[56ch] ${LEAD}`}>
          The same connected systems, seen from where you stand: the business you run, the desk you work at, or how big you
          are today.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          {SOLUTION_GROUPS.map((group) => (
            <a
              key={group.id}
              href={`#group-${group.id}`}
              className="rounded-full border border-[#e3e5e8] bg-white px-4 py-2 text-[14px] font-medium text-[#1f2733] transition hover:border-[#f36b21] hover:text-[#c2410c]"
            >
              {group.label}
            </a>
          ))}
        </div>
      </section>

      {SOLUTION_GROUPS.map((group) => {
        const Icon = GROUP_ICON[group.id];
        return (
          <section key={group.id} id={`group-${group.id}`} aria-labelledby={`group-${group.id}-title`} className={`${wrap} scroll-mt-24 ${SECTION}`}>
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-[#fff1e8] text-[#f36b21]">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id={`group-${group.id}-title`} className="text-[clamp(1.5rem,2.6vw,2rem)] font-medium tracking-[-0.03em] text-[#16181d]">
                  {group.label}
                </h2>
                <p className="text-[15px] text-[#5f6672]">{group.note}</p>
              </div>
            </div>
            <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {solutionsIn(group.id).map((one) => (
                <SolutionCard key={one.slug} one={one} />
              ))}
            </div>
          </section>
        );
      })}

      <Closing />
    </div>
  );
}

/** /solutions/<slug>: one solution. */
export function SolutionPage({ one }: { one: Solution }) {
  const more = MORE[one.slug];
  const systems = systemsOf(one);
  const others = SOLUTIONS.filter((other) => other.group === one.group && other.slug !== one.slug);
  const faqs = [...(more?.faqs ?? []), ...COMMON_FAQS];
  const Icon = GROUP_ICON[one.group];
  const tint = more?.tint ?? { soft: "#fff1e8", strong: "#f36b21" };

  return (
    <div className="text-[#1f2733]">
      {/* The top: a big centred title, the intro, the way in and a sample board. */}
      <section className={`${wrap} pt-[clamp(2.5rem,7vw,5rem)] text-center`}>
        <nav aria-label="Breadcrumb" className="text-[13px] text-[#8a909a]">
          <Link to="/solutions" className="hover:text-[#c2410c]">
            Solutions
          </Link>
          <span aria-hidden="true" className="mx-2">
            /
          </span>
          <span>{groupLabel(one.group)}</span>
        </nav>
        <span
          className="mt-5 inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-semibold"
          style={{ background: tint.soft, color: tint.strong }}
        >
          <Icon className="size-3.5" aria-hidden="true" /> {one.label}
        </span>
        <h1 className="mx-auto mt-6 max-w-[17ch] text-[clamp(2.5rem,6vw,4.5rem)] leading-[1.03] font-medium tracking-[-0.045em] text-[#16181d]">
          {one.title}, <span style={{ color: tint.strong }}>{one.accent}</span>
        </h1>
        <p className={`mx-auto mt-6 max-w-[60ch] ${LEAD}`}>{one.intro}</p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Link to="/signup" className={BUTTON}>
            Get started <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <Link to="/signin" className={BUTTON_PLAIN}>
            Sign in
          </Link>
        </div>
        {more && <Board more={more} one={one} />}
      </section>

      {/* The systems it uses, as a row of logos. */}
      <section aria-labelledby="systems-title" className={`${wrap} ${SECTION} text-center`}>
        <h2 id="systems-title" className="text-[15px] font-medium text-[#5f6672]">
          The systems you'd use, all on the same records
        </h2>
        <ul className="mt-7 flex flex-wrap justify-center gap-x-10 gap-y-6">
          {systems.map((system) => (
            <li key={system.key}>
              <Link
                to={systemLink(system.key)}
                className="group flex w-[112px] flex-col items-center gap-2.5"
              >
                <img src={heroLogo(system.key)} alt="" width={48} height={48} className="size-12 object-contain transition-transform group-hover:-translate-y-0.5" />
                <span className="text-[14px] font-semibold text-[#1f2733]">{system.label}</span>
                {system.soon ? (
                  <span className="-mt-1.5 text-[11.5px] text-[#8a909a]">Coming soon</span>
                ) : (
                  <span className="-mt-1.5 text-[11.5px] leading-tight text-[#8a909a]">{system.about}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* The challenge: one full paragraph on this reader's situation. */}
      <section aria-labelledby="overview-title" className={`${wrap} ${SECTION}`}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div>
            <p className="text-[13px] font-semibold tracking-[0.08em] uppercase" style={{ color: tint.strong }}>
              The challenge
            </p>
            <h2 id="overview-title" className={`mt-3 ${H2}`}>
              {one.overview.heading}
            </h2>
          </div>
          <p className="text-[clamp(1.05rem,0.95rem+0.35vw,1.25rem)] leading-[1.75] text-[#3d4450] lg:pt-9">{one.overview.text}</p>
        </div>
      </section>

      {/* What gets in the way today. */}
      <section aria-labelledby="problems-title" className={`${wrap} ${SECTION}`}>
        <div className="text-center">
          <h2 id="problems-title" className={H2}>
            Sound familiar?
          </h2>
          <p className={`mx-auto mt-4 max-w-[52ch] ${LEAD}`}>What usually gets in the way, before everyone works on the same records.</p>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {one.problems.map((problem) => (
            <div key={problem.head} className="rounded-[24px] border border-[#eceef1] bg-white p-7">
              <span className="grid size-11 place-items-center rounded-xl bg-[#fdecee] text-[#df2f4a]">
                <CircleAlert className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-[18px] font-semibold tracking-[-0.015em] text-[#16181d]">{problem.head}</h3>
              <p className="mt-2 text-[15px] leading-[1.6] text-[#5f6672]">{problem.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Three features, the picture on alternating sides. */}
      {more?.features.map((feature, i) => (
        <section key={feature.title} aria-labelledby={`feature-${i}`} className={`${wrap} ${SECTION}`}>
          <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-20">
            <div className={i % 2 ? "lg:order-2" : ""}>
              <p className="text-[13px] font-semibold tracking-[0.08em] uppercase" style={{ color: tint.strong }}>
                {feature.eyebrow}
              </p>
              <h2 id={`feature-${i}`} className={`mt-3 ${H2}`}>
                {feature.title}
              </h2>
              <p className={`mt-5 ${LEAD}`}>{feature.text}</p>
              <ul className="mt-7 grid gap-3">
                {feature.points.map((point) => (
                  <li key={point} className="flex items-center gap-3 text-[15.5px] font-medium text-[#1f2733]">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full" style={{ background: tint.soft, color: tint.strong }}>
                      <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
                    </span>
                    {point}
                  </li>
                ))}
              </ul>
            </div>
            <div className={i % 2 ? "lg:order-1" : ""}>
              <FeatureCard card={feature.card} tint={tint} />
            </div>
          </div>
        </section>
      ))}

      {/* How it goes, step by step, joined by a line. */}
      <section aria-labelledby="steps-title" className={`${SECTION}`}>
        <div className="bg-[#f7f8fa] py-[clamp(3.5rem,8vw,6rem)]">
          <div className={wrap}>
            <div className="text-center">
              <h2 id="steps-title" className={H2}>
                How it works
              </h2>
              <p className={`mx-auto mt-4 max-w-[48ch] ${LEAD}`}>Step by step, on the same record. Nobody retypes, nobody chases.</p>
            </div>
            <ol className="relative mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <span aria-hidden="true" className="absolute top-6 right-[12%] left-[12%] hidden h-0.5 bg-[#e3e5e8] lg:block" />
              {one.steps.map((step, n) => (
                <li key={step.head} className="relative text-center">
                  <span
                    className="relative mx-auto grid size-12 place-items-center rounded-full text-[16px] font-semibold text-white ring-8 ring-[#f7f8fa]"
                    style={{ background: tint.strong }}
                  >
                    {n + 1}
                  </span>
                  <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.01em] text-[#16181d]">{step.head}</h3>
                  <p className="mx-auto mt-2 max-w-[28ch] text-[15px] leading-[1.6] text-[#5f6672]">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* The result: one full paragraph on what changes, on the page's soft colour. */}
      <section aria-labelledby="outcome-title" className={`${wrap} ${SECTION}`}>
        <div className="rounded-[32px] px-[clamp(1.5rem,6vw,5rem)] py-[clamp(2.5rem,6vw,4.5rem)]" style={{ background: tint.soft }}>
          <p className="text-[13px] font-semibold tracking-[0.08em] uppercase" style={{ color: tint.strong }}>
            The result
          </p>
          <h2 id="outcome-title" className={`mt-3 max-w-[22ch] ${H2}`}>
            {one.outcome.heading}
          </h2>
          <p className="mt-6 max-w-[68ch] text-[clamp(1.05rem,0.95rem+0.35vw,1.25rem)] leading-[1.75] text-[#3d4450]">{one.outcome.text}</p>
        </div>
      </section>

      {/* What they gain: each benefit with a line on why it matters. */}
      <section aria-labelledby="gets-title" className={`${wrap} ${SECTION}`}>
        <div className="text-center">
          <h2 id="gets-title" className={H2}>
            What you <span style={{ color: tint.strong }}>gain</span>
          </h2>
        </div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {one.gets.map((get) => (
            <li key={get.head} className="rounded-[20px] border border-[#eceef1] bg-white p-6">
              <span className="grid size-10 place-items-center rounded-xl bg-[#e8f8ef] text-[#00a35c]">
                <Check className="size-5" strokeWidth={2.5} aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-[#16181d]">{get.head}</h3>
              <p className="mt-2 text-[15px] leading-[1.6] text-[#5f6672]">{get.text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Questions. */}
      <section aria-labelledby="faq-title" className={`${wrap} ${SECTION}`}>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div>
            <h2 id="faq-title" className={H2}>
              Questions people ask
            </h2>
            <p className={`mt-4 ${LEAD}`}>
              Something else?{" "}
              <Link to="/about" className="font-semibold text-[#c2410c] hover:underline">
                Read about Bishnoi One
              </Link>
              .
            </p>
          </div>
          <div className="divide-y divide-[#eceef1] border-y border-[#eceef1]">
            {faqs.map((faq) => (
              <details key={faq.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-semibold text-[#16181d] [&::-webkit-details-marker]:hidden">
                  {faq.q}
                  <ChevronDown className="size-5 shrink-0 text-[#8a909a] transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="mt-3 max-w-[60ch] text-[15.5px] leading-[1.65] text-[#5f6672]">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* The others in the same group. */}
      <section aria-labelledby="more-title" className={`${wrap} ${SECTION}`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="more-title" className={H2}>
            More {groupLabel(one.group).toLowerCase()}
          </h2>
          <Link to="/solutions" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#c2410c] hover:underline">
            All solutions <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((other) => (
            <SolutionCard key={other.slug} one={other} />
          ))}
        </div>
      </section>

      <Closing />
    </div>
  );
}
