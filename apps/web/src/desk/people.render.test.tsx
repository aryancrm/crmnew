// The desks' side box names its button for what it does (29 Nov, the office pages' check: its
// "Start" beside the top bar's "Start my day", the day's attendance): Take orders, Stop taking orders.
import type { DeskDuty, Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { DeskPeople } from "./people";

const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean);

const team: DeskDuty = {
  desk: "dispatch",
  people: [
    { id: 656, name: "Tiara Evangelista", title: null, startedAt: null, open: 0, doneToday: 0 },
    { id: 657, name: "Emie Bacoron", title: null, startedAt: "2026-11-29T01:00:00Z", open: 2, doneToday: 0 },
    { id: 658, name: "Glyssa Delfino", title: null, startedAt: null, open: 0, doneToday: 0 },
  ],
  canStart: true,
  waiting: 1,
  unassigned: 0,
};

describe("the desk's side box", () => {
  it("says Take orders and Stop taking orders, never a bare Start or Stop", () => {
    const queries = new QueryClient();
    queries.setQueryData(ME, { id: 656, name: "Tiara Evangelista", role: "dispatch", roleLabel: "Dispatch" } as unknown as Me);
    queries.setQueryData(["desk", "dispatch", "team"], team);
    const text = words(
      renderToString(
        <QueryClientProvider client={queries}>
          <MemoryRouter initialEntries={["/"]}>
            <DeskPeople desk="dispatch" />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    // Her own button, and the one of whoever is taking orders.
    expect(text).toEqual(expect.arrayContaining(["Take orders", "Stop taking orders", "not taking orders", "+ 1 not taking orders"]));
    expect(text).not.toContain("Start");
    expect(text).not.toContain("Stop");
    expect(text).not.toContain("not started");
  });
});
