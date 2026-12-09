// Help and guides (Aryan, 7 Dec): /help lists every how-to, searchable and grouped, /help/<slug> is one.
// Each guide: who it is for, the steps with the screen's own words, what happens next, tips and the
// guides that go with it. Words: help-data.ts. The look is the Solutions and Systems pages'.

import { ArrowRight, Info, Lightbulb, Search } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ALL_SYSTEMS } from "../workspaces";
import { HELP_GROUPS, type Guide, GUIDES, guideLink } from "./help-data";
import { heroLogo } from "./hero-logos";
import { Closing, H2, LEAD, SECTION, wrap } from "./solutions";
import { systemLink } from "./systems-data";

const ORANGE = { soft: "#fff1e8", strong: "#f36b21" };
const systemsOf = (guide: Guide) =>
  guide.who.map((key) => ALL_SYSTEMS.find((one) => one.key === key)).filter((one) => one !== undefined);

/** A guide as a card: its title, line and the systems it is for. */
export function GuideCard({ guide }: { guide: Guide }) {
  return (
    <Link
      to={guideLink(guide)}
      className="group flex flex-col justify-between gap-5 rounded-[20px] border border-[#eceef1] bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-[0_20px_50px_-25px_rgba(20,30,50,0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]"
    >
      <span>
        <span className="block text-[17px] font-semibold tracking-[-0.015em] text-[#16181d]">{guide.title}</span>
        <span className="mt-1.5 block text-[14.5px] leading-[1.55] text-[#5f6672]">{guide.summary}</span>
      </span>
      <span className="flex items-center justify-between gap-3">
        <span className="flex -space-x-1.5">
          {systemsOf(guide)
            .slice(0, 4)
            .map((system) => (
              <img
                key={system.key}
                src={heroLogo(system.key)}
                alt={system.label}
                title={system.label}
                className="size-7 rounded-full bg-[#f4f5f7] object-contain p-1 ring-2 ring-white"
              />
            ))}
        </span>
        <span className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-[#c2410c]">
          Read <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </span>
      </span>
    </Link>
  );
}

/** /help: every guide, with a search, in its groups. */
export function HelpIndex() {
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const found = (guide: Guide) =>
    !words ||
    [guide.title, guide.summary, ...systemsOf(guide).map((one) => one.label), ...guide.steps.map((step) => `${step.head} ${step.text}`)]
      .join(" ")
      .toLowerCase()
      .includes(words);
  const shown = GUIDES.filter(found);

  return (
    <div className="text-[#1f2733]">
      <section className={`${wrap} pt-[clamp(3rem,8vw,6rem)] text-center`}>
        <span className="inline-flex rounded-full bg-[#fff1e8] px-4 py-1.5 text-[13px] font-semibold text-[#c2410c]">Help and guides</span>
        <h1 className="mx-auto mt-6 max-w-[16ch] text-[clamp(2.6rem,6vw,4.6rem)] leading-[1.02] font-medium tracking-[-0.045em] text-[#16181d]">
          How do I <span className="text-[#f36b21]">…?</span>
        </h1>
        <p className={`mx-auto mt-6 max-w-[56ch] ${LEAD}`}>
          Short, step-by-step guides for the everyday work in Bishnoi One, written with the words you see on the screen.
        </p>
        <label className="mx-auto mt-9 flex max-w-[560px] items-center gap-3 rounded-full border border-[#e3e5e8] bg-white px-5 py-3.5 shadow-[0_10px_30px_-20px_rgba(20,30,50,0.35)] focus-within:border-[#f36b21]">
          <Search className="size-5 shrink-0 text-[#8a909a]" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search the guides, e.g. leave, order, password"
            aria-label="Search the guides"
            className="w-full bg-transparent text-[16px] text-[#1f2733] outline-none placeholder:text-[#8a909a]"
          />
        </label>
        {!words && (
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {HELP_GROUPS.map((group) => (
              <a
                key={group.id}
                href={`#help-${group.id}`}
                className="rounded-full border border-[#e3e5e8] bg-white px-4 py-2 text-[14px] font-medium text-[#1f2733] transition hover:border-[#f36b21] hover:text-[#c2410c]"
              >
                {group.label}
              </a>
            ))}
          </div>
        )}
      </section>

      {words ? (
        <section aria-label="Search results" className={`${wrap} pt-12`}>
          <p className="text-[15px] text-[#5f6672]">
            {shown.length ? `${shown.length} guide${shown.length === 1 ? "" : "s"} found` : "No guide found. Try another word, or ask your team lead."}
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((guide) => (
              <GuideCard key={guide.slug} guide={guide} />
            ))}
          </div>
        </section>
      ) : (
        HELP_GROUPS.map((group) => (
          <section key={group.id} id={`help-${group.id}`} aria-labelledby={`help-${group.id}-title`} className={`${wrap} scroll-mt-24 ${SECTION}`}>
            <h2 id={`help-${group.id}-title`} className="text-[clamp(1.5rem,2.6vw,2rem)] font-medium tracking-[-0.03em] text-[#16181d]">
              {group.label}
            </h2>
            <p className="text-[15px] text-[#5f6672]">{group.note}</p>
            <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {GUIDES.filter((guide) => guide.group === group.id).map((guide) => (
                <GuideCard key={guide.slug} guide={guide} />
              ))}
            </div>
          </section>
        ))
      )}

      <Closing />
    </div>
  );
}

/** /help/<slug>: one guide. */
export function GuidePage({ guide }: { guide: Guide }) {
  const group = HELP_GROUPS.find((one) => one.id === guide.group);
  const systems = systemsOf(guide);
  const related = guide.related.map((slug) => GUIDES.find((one) => one.slug === slug)).filter((one) => one !== undefined);

  return (
    <div className="text-[#1f2733]">
      <article className={`${wrap} pt-[clamp(2.5rem,7vw,5rem)]`}>
        <div className="mx-auto max-w-[760px]">
          <nav aria-label="Breadcrumb" className="text-[13px] text-[#8a909a]">
            <Link to="/help" className="hover:text-[#c2410c]">
              Help and guides
            </Link>
            <span aria-hidden="true" className="mx-2">
              /
            </span>
            <span>{group?.label}</span>
          </nav>
          <h1 className="mt-5 text-[clamp(2.1rem,5vw,3.4rem)] leading-[1.06] font-medium tracking-[-0.04em] text-[#16181d]">{guide.title}</h1>
          <p className={`mt-5 ${LEAD}`}>{guide.summary}</p>

          {systems.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-2 text-[14px] text-[#5f6672]">
              <span>For:</span>
              {systems.map((system) => (
                <Link
                  key={system.key}
                  to={systemLink(system.key)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e3e5e8] bg-white py-1 pr-3 pl-1.5 font-medium text-[#1f2733] hover:border-[#f36b21]"
                >
                  <img src={heroLogo(system.key)} alt="" className="size-5 object-contain" />
                  {system.label}
                </Link>
              ))}
            </div>
          )}

          {guide.where && (
            <p className="mt-8 flex gap-3 rounded-[16px] bg-[#f7f8fa] px-5 py-4 text-[15px] leading-[1.6] text-[#3d4450]">
              <Info className="mt-0.5 size-5 shrink-0 text-[#8a909a]" aria-hidden="true" />
              <span>
                <span className="font-semibold text-[#16181d]">Where: </span>
                {guide.where}
              </span>
            </p>
          )}

          <h2 className="mt-12 text-[22px] font-semibold tracking-[-0.02em] text-[#16181d]">Steps</h2>
          <ol className="mt-5 grid gap-4">
            {guide.steps.map((step, n) => (
              <li key={step.head} className="flex gap-4 rounded-[18px] border border-[#eceef1] bg-white p-5">
                <span className="grid size-9 shrink-0 place-items-center rounded-full text-[15px] font-semibold text-white" style={{ background: ORANGE.strong }}>
                  {n + 1}
                </span>
                <span>
                  <span className="block text-[16.5px] font-semibold text-[#16181d]">{step.head}</span>
                  <span className="mt-1 block text-[15px] leading-[1.65] text-[#5f6672]">{step.text}</span>
                </span>
              </li>
            ))}
          </ol>

          {guide.next && (
            <section aria-labelledby="next-title" className="mt-10 rounded-[22px] px-6 py-6" style={{ background: ORANGE.soft }}>
              <h2 id="next-title" className="text-[18px] font-semibold text-[#16181d]">
                What happens next
              </h2>
              <p className="mt-2 text-[15.5px] leading-[1.7] text-[#3d4450]">{guide.next}</p>
            </section>
          )}

          {guide.tips.length > 0 && (
            <section aria-labelledby="tips-title" className="mt-10">
              <h2 id="tips-title" className="flex items-center gap-2 text-[18px] font-semibold text-[#16181d]">
                <Lightbulb className="size-5 text-[#f59e0b]" aria-hidden="true" /> Good to know
              </h2>
              <ul className="mt-3 grid gap-2.5">
                {guide.tips.map((tip) => (
                  <li key={tip} className="flex gap-3 text-[15px] leading-[1.65] text-[#3d4450]">
                    <span aria-hidden="true" className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-[#c7cbd1]" />
                    {tip}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="mt-10 border-t border-[#eceef1] pt-6 text-[15px] text-[#5f6672]">
            Still stuck? Ask your team lead or the company's Administrator.
          </p>
        </div>
      </article>

      {related.length > 0 && (
        <section aria-labelledby="related-title" className={`${wrap} ${SECTION}`}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="related-title" className={H2}>
              Related guides
            </h2>
            <Link to="/help" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#c2410c] hover:underline">
              All guides <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((one) => (
              <GuideCard key={one.slug} guide={one} />
            ))}
          </div>
        </section>
      )}

      <Closing />
    </div>
  );
}
