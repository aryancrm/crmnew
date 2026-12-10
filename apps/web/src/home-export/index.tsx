// The exported home page's sections (public/home-export), shown under the sign-in page for now,
// before they are redesigned. Its styles are scoped to the `.hx` box by
// scripts/scope-home-export.mjs, so the rest of the app looks the same.

import { type ReactNode, useEffect } from "react";
import {
  Capabilities,
  CtaBand,
  DashboardStage,
  HowItWorks,
  Integrations,
  PeoplePills,
  QuoteBand,
  Statement,
  StatsBand,
  WordsSplit,
  WorkflowStages,
} from "./HomePage.jsx";
import { ApproveSection } from "./approve-section";
import { HeroSplit } from "./hero-split";
import { Footer, Navbar } from "./site-nav";
import { ProductShowcase, SystemsRail } from "./systems-section";

/** The page's first screen: the export's navbar and our two-column hero (hero-split.tsx). The systems section and the rest come under it (HomeExport). */
export function HomeTop() {
  return (
    <div className="hx">
      <Navbar />
      <HeroSplit />
    </div>
  );
}

export default function HomeExport() {
  // Opened from another page's Sign in (/login#systems): once these sections are in, go there.
  useEffect(() => {
    if (window.location.hash === "#systems") document.getElementById("systems")?.scrollIntoView();
  }, []);

  // The rest of the export's page, section by section. The systems row and the showcase are
  // ours (systems-section.tsx): the export's eight systems plus the portal's 14 workspaces.
  return (
    <div className="hx">
      <SystemsRail />
      <ProductShowcase />
      <DashboardStage />
      <Statement />
      <PeoplePills />
      <QuoteBand />
      <WordsSplit />
      <WorkflowStages />
      <ApproveSection />
      <Capabilities />
      <StatsBand />
      <HowItWorks />
      <Integrations />
      <CtaBand />
      <Footer />
    </div>
  );
}

/** The About page (/about): the navbar, what is inside Bishnoi One (portal/about.tsx, kept outside
 *  `.hx` so the export's styles leave it alone), then the footer. */
export function AboutPage({ children }: { children: ReactNode }) {
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  return (
    <>
      <div className="hx">
        <Navbar />
      </div>
      <div className="pt-[66px]">{children}</div>
      {/* hx--flush: no line above the footer and less room, straight under the closing banner. */}
      <div className="hx hx--flush">
        <Footer />
      </div>
    </>
  );
}
