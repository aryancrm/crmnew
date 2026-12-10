// The Solutions routes (/solutions and /solutions/<slug>, Aryan 3 Dec), under the home page's navbar
// and above its footer, as the About page (about-page.tsx).

import { lazy, Suspense } from "react";
import { Navigate, useParams } from "react-router-dom";
import { SOLUTIONS } from "./solutions-data";
import { SolutionPage, SolutionsIndex } from "./solutions";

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

export function SolutionsRoute() {
  return (
    <Frame>
      <SolutionsIndex />
    </Frame>
  );
}

export function SolutionRoute() {
  const { slug } = useParams();
  const one = SOLUTIONS.find((each) => each.slug === slug);
  if (!one) return <Navigate to="/solutions" replace />;
  // key: a new page scrolls to the top (AboutPage does it once when it first shows).
  return (
    <Frame key={one.slug}>
      <SolutionPage one={one} />
    </Frame>
  );
}
