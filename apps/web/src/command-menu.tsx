// The top bar's search (UI guide 3, PLAN 52): a Search button with its ⌘K / Ctrl+K hint that opens
// one command menu for the open app's pages and for the people and records the old search box found
// (/api/search). The same menu on a phone, behind the magnifier.

import { prcLabel } from "./words";
import type { SearchResult } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "./api";
import { useMe } from "./auth";
import { Button } from "./components/ui/button";
import { CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "./components/ui/command";
import { medicineLabel } from "./inventory/names";
import { allItems, type MenuGroup, type MenuItem } from "./menus";
import { NoResults } from "./no-results";

/** What the search finds for the words typed (two letters or more), as lines to open. */
export function useSearchResults(text: string) {
  // HR searches people only, by what HR knows them by (26 Nov).
  const hr = useMe().data?.role === "hr";
  const hint = hr ? "Search people by name, login ID, email or employee ID" : "Search medicines, customers, orders, invoices, cases, people";
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setAsked(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const found = useQuery({
    queryKey: ["search", asked],
    queryFn: () => api<SearchResult>(`/api/search?q=${encodeURIComponent(asked)}`),
    enabled: asked.length >= 2,
    placeholderData: (previous) => previous,
  });
  const results: { to: string; label: string; sub: string }[] = [
    // A case on the Online desk, by its code or the website's number (main, 19 Dec: "2MG-100102").
    ...(found.data?.cases ?? []).map((row) => ({
      to: `/leads/${row.id}`,
      label: `${row.webRef ?? row.code} · ${row.name}`,
      sub: `Online case ${row.code}${row.webRef ? " · from the website" : ""}${row.state === "open" ? "" : ` · ${row.state}`}`,
    })),
    // An order code or PO typed: the order first.
    ...(found.data?.orders ?? []).map((row) => ({
      to: `/orders/${row.id}`,
      label: `${row.code} · ${row.customer}`,
      sub: `Order · ${row.status}`,
    })),
    // An invoice number: its order (29 Nov, the walk: "2MG-SI-000017" found nothing).
    ...(found.data?.invoices ?? []).map((row) => ({
      to: `/orders/${row.orderId}`,
      label: `${row.code} · ${row.customer}`,
      sub: `Invoice of order ${row.orderCode} · ${row.status}`,
    })),
    ...(found.data?.people ?? []).map((row) =>
      hr
        ? {
            to: `/hr/people/${row.id}`,
            label: row.name,
            sub: [row.left ? "Left" : "Person", row.title, row.team, row.login, row.employeeCode].filter(Boolean).join(" · "),
          }
        : row.opens === "page" && row.seatId
          ? {
              to: `/my-team/seat/${row.seatId}`,
              label: row.name,
              sub: ["Person", row.title, row.team, row.login].filter(Boolean).join(" · "),
            }
          : {
              // Anyone else: a chat with them (29 Nov: the search promised people and found none),
              // the one already open, else a new one to them.
              to: row.threadId ? `/messages/${row.threadId}` : `/messages?to=${row.id}`,
              label: row.name,
              sub: ["Message", row.title, row.team].filter(Boolean).join(" · "),
            },
    ),
    ...(found.data?.medicines ?? []).map((row) => ({
      to: `/medicines/${row.id}`,
      label: medicineLabel(row.name, row.strength),
      sub: row.sku ? `Medicine · ${row.sku}` : "Medicine",
    })),
    ...(found.data?.customers ?? []).map((row) => ({
      to: `/customers/${row.id}`,
      label: row.name,
      // A doctor's PRC number with him (29 Nov: he is found by it too).
      sub: [row.kind[0]?.toUpperCase() + row.kind.slice(1), prcLabel(row.prc), row.city].filter(Boolean).join(" · "),
    })),
  ];
  return { hint, asked, found, results };
}

/** Every page of the open app's menu once (folders' pages and tabs too), each with the menu item it
 *  sits under, so a tab such as "Today" reads "Time & Attendance › Today". */
function pagesOf(groups: MenuGroup[]): { to: string; label: string; icon: MenuItem["icon"]; under?: string }[] {
  const seen = new Set<string>();
  const pages: { to: string; label: string; icon: MenuItem["icon"]; under?: string }[] = [];
  for (const group of groups)
    for (const top of group.items)
      for (const item of allItems([top])) {
        // A folder only opens its list; its pages are listed themselves.
        if (item.children || seen.has(item.to)) continue;
        seen.add(item.to);
        pages.push({ to: item.to, label: item.label, icon: item.icon, ...(item === top ? {} : { under: top.label }) });
      }
  return pages;
}

/** ⌘K on a Mac, Ctrl K elsewhere. */
const onMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

export function CommandMenu({ groups }: { groups: MenuGroup[] }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const navigate = useNavigate();
  const where = useLocation();
  const search = useSearchResults(text);

  // Ctrl+K / ⌘K opens it from anywhere in the app (and closes it again).
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((now) => !now);
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);

  const show = (next: boolean) => {
    setOpen(next);
    if (!next) setText("");
  };
  const go = (to: string) => {
    show(false);
    // A customer's page opened from here goes back to the page the search was typed on (29 Nov).
    navigate(to, { state: { from: `${where.pathname}${where.search}` } });
  };

  const words = text.trim().toLowerCase();
  const pages = pagesOf(groups).filter(
    (page) => !words || page.label.toLowerCase().includes(words) || Boolean(page.under?.toLowerCase().includes(words)),
  );
  const searching = search.asked.length >= 2;

  return (
    <>
      {/* From sm up: the wide button with its hint; on a phone only the magnifier (Aryan, 28 Nov). */}
      <Button
        variant="outline"
        onClick={() => show(true)}
        aria-label={search.hint}
        title={search.hint}
        className="hidden h-9 w-full max-w-sm min-w-0 shrink justify-start gap-2 bg-muted/50 px-3 font-normal text-muted-foreground shadow-none sm:flex"
      >
        <Search className="size-4" aria-hidden="true" />
        <span className="flex-1 text-left">Search</span>
        <kbd className="pointer-events-none rounded border border-border bg-background px-1.5 font-mono text-[11px] text-muted-foreground">
          {onMac ? "⌘K" : "Ctrl K"}
        </kbd>
      </Button>
      <Button variant="ghost" size="icon" onClick={() => show(true)} aria-label={search.hint} className="ml-auto rounded-full sm:hidden">
        <Search className="size-[18px]" aria-hidden="true" />
      </Button>

      <CommandDialog open={open} onOpenChange={show} title="Search" description={search.hint}>
        <CommandInput placeholder={search.hint} value={text} onValueChange={setText} />
        <CommandList className="max-h-[min(420px,60dvh)]">
          {pages.length > 0 && (
            <CommandGroup heading="Pages">
              {pages.map((page) => (
                <CommandItem key={`page:${page.to}`} value={`page:${page.to}`} onSelect={() => go(page.to)}>
                  <page.icon className="text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">
                    {page.under && <span className="text-muted-foreground">{page.under} › </span>}
                    {page.label}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {searching && pages.length > 0 && <CommandSeparator />}
          {searching && (
            <CommandGroup heading={search.found.data ? "People and records" : undefined}>
              {search.found.isPending ? (
                <div className="px-2 py-2 text-sm text-muted-foreground">Searching…</div>
              ) : search.found.isError ? (
                <div className="px-2 py-2 text-sm text-bad">Search didn't work. Try again.</div>
              ) : search.results.length === 0 ? (
                pages.length === 0 && (
                  <NoResults title={<>No results for &ldquo;{search.asked}&rdquo;</>} size={88}>
                    Check the spelling, or search by a medicine, a customer, a doctor's PRC number, an order, invoice or website order number, or a person's name.
                  </NoResults>
                )
              ) : (
                search.results.map((row, index) => (
                  <CommandItem key={`${row.to}:${index}`} value={`found:${index}:${row.to}`} onSelect={() => go(row.to)} className="flex-col items-start gap-0">
                    <span className="text-[13px] font-medium">{row.label}</span>
                    <span className="text-xs text-muted-foreground">{row.sub}</span>
                  </CommandItem>
                ))
              )}
            </CommandGroup>
          )}
          {!searching && pages.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No page by that name. Type at least two letters to search people and records.</p>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
