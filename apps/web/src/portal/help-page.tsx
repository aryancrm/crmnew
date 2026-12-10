// The help routes (/help and /help/<slug>, Aryan 7 Dec), framed as the Solutions pages are
// (solutions-page.tsx): under the home page's navbar and above its footer.

import { lazy, Suspense } from "react";
import { Navigate, useParams } from "react-router-dom";
import { GuidePage, HelpIndex } from "./help";
import { GUIDES } from "./help-data";

const AboutPage = lazy(() => import("../home-export").then((module) => ({ default: module.AboutPage })));

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative isolate min-h-dvh overflow-x-clip bg-white font-[Poppins_Text,Poppins,sans-serif] text-[#1f2733]">
      <Suspense fallback={<div className="min-h-dvh bg-white" />}>
        <AboutPage>{children}</AboutPage>
      </Suspense>
    </main>
  );
}

export function HelpRoute() {
  return (
    <Frame>
      <HelpIndex />
    </Frame>
  );
}

export function GuideRoute() {
  const { slug } = useParams();
  const guide = GUIDES.find((each) => each.slug === slug);
  if (!guide) return <Navigate to="/help" replace />;
  // key: a new page scrolls to the top (AboutPage does it once when it first shows).
  return (
    <Frame key={guide.slug}>
      <GuidePage guide={guide} />
    </Frame>
  );
}
