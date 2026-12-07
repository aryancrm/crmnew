// The one sign-in (4 Dec 2026): a new browser gets the sign-in; someone signed in goes to their portal.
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

const page = () =>
  renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/signin"]}>
        <Routes>
          <Route path="/signin" element={<ChooseSystem />} />
          <Route path="/me" element={<p>The portal</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("/signin", () => {
  it("asks for the sign-in, with no systems grid", () => {
    state.signedIn = false;
    const html = page();
    expect(html).toContain("Sign in to your company");
    expect(html).not.toContain("Choose the system");
  });
  it("doesn't ask someone signed in: they go on to their portal", () => {
    state.signedIn = true;
    expect(page()).not.toContain("Sign in to your company");
  });
});
