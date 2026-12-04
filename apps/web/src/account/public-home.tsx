// The home page (5 Dec 2026: at the root, "/", for anyone not signed in; it was /login). Its
// navbar and hero, then the sections (home-export, Aryan 23 Nov). Sign in opens /signin.

import "@fontsource-variable/inter";
import { lazy, Suspense } from "react";

const HomeExport = lazy(() => import("../home-export"));
const HomeTop = lazy(() => import("../home-export").then((module) => ({ default: module.HomeTop })));

export function PublicHome() {
  return (
    <main className="relative isolate overflow-x-hidden bg-[#f6f7fb] font-[Inter_Variable,Inter,sans-serif] text-[#1f2733]">
      {/* Soft colour behind the glass, faded, one layer down the whole page so the sections run on. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-20 overflow-hidden">
        <div className="absolute -top-40 -left-32 size-[34rem] rounded-full bg-[#ffd9c2] opacity-60 blur-[120px]" />
        <div className="absolute top-[33vh] -right-40 size-[36rem] rounded-full bg-[#cfe8d8] opacity-60 blur-[120px]" />
        <div className="absolute top-[calc(100vh-20rem)] left-1/3 size-[32rem] rounded-full bg-[#dcd6ff] opacity-50 blur-[120px]" />
        <div className="absolute top-[calc(100vh+16rem)] -right-48 size-[34rem] rounded-full bg-[#ffd9c2] opacity-50 blur-[130px]" />
        <div className="absolute top-[calc(100vh+38rem)] -left-48 size-[34rem] rounded-full bg-[#cfe8d8] opacity-50 blur-[130px]" />
        <div className="absolute bottom-[44rem] -left-48 size-[34rem] rounded-full bg-[#ffd9c2] opacity-50 blur-[130px]" />
        <div className="absolute bottom-[24rem] -right-48 size-[34rem] rounded-full bg-[#cfe8d8] opacity-50 blur-[130px]" />
        <div className="absolute bottom-0 left-1/3 size-[32rem] rounded-full bg-[#dcd6ff] opacity-45 blur-[130px]" />
      </div>
      {/* The first screen is the home page's navbar and hero (home-export, Aryan 23 Nov). */}
      <Suspense fallback={<div className="min-h-dvh bg-white" />}>
        <HomeTop />
      </Suspense>

      <Suspense fallback={null}>
        <HomeExport />
      </Suspense>
    </main>
  );
}
