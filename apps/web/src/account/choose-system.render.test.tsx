// The sign-in (10 Dec 2026): the apps first, each to its own sign-in, and the Employee portal's
// sign-in for whoever isn't sure; someone signed in goes to their portal.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  signedIn: false,
  role: "medrep",
  // Several companies on the server: null with one; inside once this browser signed in to one.
  company: null as null | { orgId: string; name: string; code: string; loginDomain: string },
  inside: true as boolean | undefined,
}));

vi.mock("../auth", () => ({
  ME: ["me"],
  useMe: () => ({ data: state.signedIn ? { id: 1, name: "Ryan", role: state.role, channel: null, divisions: [] } : null }),
}));
vi.mock("../companies", () => ({ useCompany: () => state.company, useInsideCompany: () => state.inside }));
vi.mock("./login", () => ({
  SignIn: ({ title }: { title?: string }) => <p>{title ?? "Sign in to your Employee portal"}</p>,
  seesGrid: (me: { role: string }) => me.role === "admin",
}));

const { ChooseSystem } = await import("./choose-system");

const page = (at = "/signin") =>
  renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/signin" element={<ChooseSystem />} />
          <Route path="/me" element={<p>The portal</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("/signin", () => {
  it("shows the apps, each opening its own sign-in, and the way to the Employee portal", () => {
    state.signedIn = false;
    const html = page();
    expect(html).toContain("Choose the app you want to open");
    expect(html).toContain('href="/login/finance"');
    expect(html).toContain('href="/signin?portal=1"');
    expect(html).not.toContain("Sign in to your company");
  });
  it("asks for the Employee portal's sign-in when picked, with the way back to the apps", () => {
    state.signedIn = false;
    const html = page("/signin?portal=1");
    expect(html).toContain("Sign in to your Employee portal");
    expect(html).toContain("Back to the apps");
    expect(html).not.toContain("Choose the app");
  });
  it("doesn't ask someone signed in: they go on to their portal", () => {
    state.signedIn = true;
    expect(page()).not.toContain("Choose the app");
  });
});

// Aryan, 26-27 Nov, put back 19 Dec: "when we click on sign in, there is a company sign-in, then
// that company's systems come up".
describe("/signin with several companies on the server", () => {
  const gm = { orgId: "749607", name: "Getmeds Philippines Inc.", code: "GM", loginDomain: "getmeds.ph" };
  beforeEach(() => Object.assign(state, { signedIn: false, role: "medrep", company: null, inside: true }));

  it("asks for the company first on a browser in no company yet", () => {
    Object.assign(state, { company: gm, inside: false });
    const html = page();
    expect(html).toContain("Sign in to your company");
    expect(html).not.toContain("Choose the app");
    expect(html).not.toContain("Back to the apps");
  });
  it("then shows the company's name over its systems, with the way out of the company", () => {
    Object.assign(state, { company: gm, inside: true });
    const html = page();
    expect(html).toContain("Getmeds Philippines Inc.");
    expect(html).toContain('href="/login/finance"');
    expect(html).toContain("Sign out of the company");
    expect(html).not.toContain("Sign in to your company");
  });
  it("shows the systems to the company's ID once signed in; anyone else goes to their portal", () => {
    Object.assign(state, { company: gm, inside: true, signedIn: true, role: "admin" });
    expect(page()).toContain('href="/login/management"');
    state.role = "finance";
    expect(page()).not.toContain("Choose the app");
  });
  it("with one company, the systems show at once, no company step and no way out of it", () => {
    const html = page();
    expect(html).toContain("Choose the app you want to open");
    expect(html).not.toContain("Sign out of the company");
  });
});
