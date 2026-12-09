// The sign-in (10 Dec 2026): the apps first, each to its own sign-in, and the Employee portal's
// sign-in for whoever isn't sure; someone signed in goes to their portal.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ signedIn: false }));

vi.mock("../auth", () => ({
  ME: ["me"],
  useMe: () => ({ data: state.signedIn ? { id: 1, name: "Ryan", role: "medrep", channel: null, divisions: [] } : null }),
}));
vi.mock("./login", () => ({ SignIn: () => <p>Sign in to your company</p> }));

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
    expect(html).toContain("Sign in to your company");
    expect(html).toContain("Back to the apps");
    expect(html).not.toContain("Choose the app");
  });
  it("doesn't ask someone signed in: they go on to their portal", () => {
    state.signedIn = true;
    expect(page()).not.toContain("Sign in to your company");
  });
});
