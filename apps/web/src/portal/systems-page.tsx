// The systems' routes (/systems and /systems/<key>, Aryan 7 Dec), framed as the Solutions pages are
// (solutions-page.tsx): under the home page's navbar and above its footer.

import { lazy, Suspense } from "react";
import { Navigate, useParams } from "react-router-dom";
import { ALL_SYSTEMS } from "../workspaces";
import { SystemPageView, SystemsIndex } from "./systems";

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

export function SystemsRoute() {
  return (
    <Frame>
      <SystemsIndex />
    </Frame>
  );
}

export function SystemRoute() {
  const { key } = useParams();
  const system = ALL_SYSTEMS.find((each) => each.key === key);
  if (!system) return <Navigate to="/systems" replace />;
  // key: a new page scrolls to the top (AboutPage does it once when it first shows).
  return (
    <Frame key={system.key}>
      <SystemPageView system={system} />
    </Frame>
  );
}
