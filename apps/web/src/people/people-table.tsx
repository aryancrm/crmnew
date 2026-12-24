// One people table for HR's Employees and the Admin Console's Users (PLAN 52, 23 Dec 2026, the
// developer: "same lang naman tiba? ... dapat same sila ng nakikita"). The same people, the same
// columns, filters, spacing and menu; HR's list is the employees (an Employee ID), the Admin's is
// the same employees plus the non-employee accounts, with sign-in columns. Built on shadcn/ui.
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Ellipsis, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { type FacetOption, FacetedFilter } from "../components/ui/faceted-filter";
import { Input, NativeSelect } from "../components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";

export type Tone = "good" | "info" | "warn" | "bad" | "grey";
export type PeopleRow = {
  id: number;
  name: string;
  email: string | null;
  employeeCode: string | null;
  /** In HR's records: with no Employee ID yet they are an employee to complete, not an outsider. */
  employee?: boolean;
  designation: string | null;
  department: string | null;
  hireDate: string | null;
  status: { key: string; label: string; tone: Tone };
  /** Words the text filter also reads (role, login ID…). */
  words?: string;
};
export type Facet = { key: string; title: string; options: FacetOption[]; test: (row: PeopleRow, value: string) => boolean };
export type Column = { head: string; cell: (row: PeopleRow) => ReactNode };

const PER_PAGE = [10, 25, 50, 100];
const initials = (name: string) =>
  name
    .split(" ")
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
const day = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" }) : "—");

export function PeopleTable({
  title,
  description,
  actions,
  rows,
  facets,
  startWith = {},
  extraColumns = [],
  menu,
  noun = "people",
}: {
  title: string;
  description: ReactNode;
  actions?: ReactNode;
  rows: PeopleRow[];
  facets: Facet[];
  /** Filters set when the page opens (Status: Active). */
  startWith?: Record<string, string[]>;
  extraColumns?: Column[];
  /** The ••• menu's items for a row. */
  menu?: (row: PeopleRow) => ReactNode;
  noun?: string;
}) {
  const navigate = useNavigate();
  /** The day hired shows where there is room: later when the list has columns of its own. */
  const hiredFrom = extraColumns.length ? "hidden 2xl:table-cell" : "hidden xl:table-cell";
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Record<string, string[]>>(startWith);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const words = q.trim().toLowerCase();
  const shown = rows.filter(
    (row) =>
      facets.every((facet) => !(picked[facet.key]?.length) || (picked[facet.key] ?? []).some((value) => facet.test(row, value))) &&
      (!words || `${row.name} ${row.email ?? ""} ${row.employeeCode ?? ""} ${row.designation ?? ""} ${row.department ?? ""} ${row.words ?? ""}`.toLowerCase().includes(words)),
  );
  const pages = Math.max(1, Math.ceil(shown.length / perPage));
  const current = Math.min(page, pages);
  const here = shown.slice((current - 1) * perPage, current * perPage);
  const allHere = here.length > 0 && here.every((row) => selected.has(row.id));
  const changed = Boolean(words) || facets.some((facet) => JSON.stringify(picked[facet.key] ?? []) !== JSON.stringify(startWith[facet.key] ?? []));
  const toggle = (id: number) =>
    setSelected((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="text-muted-foreground">{description}</p>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>

      <div className="flex flex-col gap-4">
        {/* The toolbar: a text filter, dashed filter buttons with counts, reset. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <Input
              type="search"
              value={q}
              onChange={(event) => {
                setQ(event.target.value);
                setPage(1);
              }}
              placeholder={`Filter ${noun}...`}
              aria-label={`Filter ${noun}`}
              className="h-8 w-[150px] lg:w-[250px]"
            />
            {facets.map((facet) => (
              <FacetedFilter
                key={facet.key}
                title={facet.title}
                options={facet.options}
                selected={picked[facet.key] ?? []}
                onChange={(next) => {
                  setPicked((now) => ({ ...now, [facet.key]: next }));
                  setPage(1);
                }}
              />
            ))}
            {changed && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 lg:px-3"
                onClick={() => {
                  setPicked(startWith);
                  setQ("");
                  setPage(1);
                }}
              >
                Reset <X />
              </Button>
            )}
          </div>
          <span className="text-sm text-muted-foreground">
            {shown.length} {noun}
          </span>
        </div>

        <div className="overflow-hidden rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-8 pl-3 sm:w-12 sm:pl-5">
                  <Checkbox
                    checked={allHere}
                    onCheckedChange={() =>
                      setSelected((now) => {
                        const next = new Set(now);
                        for (const row of here) {
                          if (allHere) next.delete(row.id);
                          else next.add(row.id);
                        }
                        return next;
                      })
                    }
                    aria-label="Select all on this page"
                  />
                </TableHead>
                <TableHead>Name</TableHead>
                {/* A narrow screen keeps the name, the status and the row's menu in sight (24 Dec: they sat off to
                    the right on a small laptop); the designation goes under the name on a phone. */}
                <TableHead className="hidden sm:table-cell">Employee ID</TableHead>
                <TableHead className="hidden md:table-cell">Designation</TableHead>
                <TableHead className={hiredFrom}>Date hired</TableHead>
                {extraColumns.map((column) => (
                  <TableHead key={column.head} className="hidden xl:table-cell">
                    {column.head}
                  </TableHead>
                ))}
                <TableHead>Status</TableHead>
                <TableHead className="w-10 pr-2 sm:w-14 sm:pr-5">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {here.map((row) => (
                <TableRow key={row.id} data-state={selected.has(row.id) ? "selected" : undefined} className="cursor-pointer" onClick={() => navigate(`/hr/people/${row.id}`)}>
                  <TableCell className="pl-3 sm:pl-5" onClick={(event) => event.stopPropagation()}>
                    <Checkbox checked={selected.has(row.id)} onCheckedChange={() => toggle(row.id)} aria-label={`Select ${row.name}`} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <span className="hidden size-9 shrink-0 place-items-center rounded-full bg-brand-tint text-xs font-semibold text-brand-dark sm:grid">{initials(row.name)}</span>
                      <div className="min-w-0">
                        <Link to={`/hr/people/${row.id}`} onClick={(event) => event.stopPropagation()} className="block font-medium hover:underline">
                          {row.name}
                        </Link>
                        <span className="block text-xs whitespace-normal text-muted-foreground md:hidden">{row.designation ?? "Not assigned"}</span>
                        <span className="hidden text-xs text-muted-foreground md:block">{row.email ?? "No user account"}</span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{row.employeeCode ? <span className="font-mono text-xs">{row.employeeCode}</span> : row.employee ? <Badge variant="warn">No ID yet</Badge> : <Badge variant="grey">Non-employee</Badge>}</TableCell>
                  <TableCell className="hidden max-w-[15rem] whitespace-normal md:table-cell">
                    <span className="block">{row.designation ?? <span className="text-muted-foreground">Not assigned</span>}</span>
                    {row.department && <span className="block text-xs text-muted-foreground">{row.department}</span>}
                  </TableCell>
                  <TableCell className={`tabular-nums ${hiredFrom}`}>{day(row.hireDate)}</TableCell>
                  {extraColumns.map((column) => (
                    <TableCell key={column.head} className="hidden xl:table-cell">
                      {column.cell(row)}
                    </TableCell>
                  ))}
                  <TableCell>
                    <Badge variant={row.status.tone}>{row.status.label}</Badge>
                  </TableCell>
                  <TableCell className="pr-2 text-right sm:pr-5" onClick={(event) => event.stopPropagation()}>
                    {menu && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${row.name}`}>
                            <Ellipsis />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-60">
                          {menu(row)}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {here.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={7 + extraColumns.length} className="h-28 text-center text-muted-foreground">
                    No results.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* The footer: what is selected, rows per page, the pages. */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-1 text-sm">
          <span className="text-muted-foreground">
            {selected.size} of {shown.length} row(s) selected.
          </span>
          <div className="flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2.5">
              Rows per page
              <NativeSelect
                value={perPage}
                onChange={(event) => {
                  setPerPage(Number(event.target.value));
                  setPage(1);
                }}
                className="h-8 w-20"
              >
                {PER_PAGE.map((one) => (
                  <option key={one} value={one}>
                    {one}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <span className="font-medium">
              Page {current} of {pages}
            </span>
            <div className="flex gap-1.5">
              <Button variant="outline" size="icon-sm" aria-label="First page" disabled={current <= 1} onClick={() => setPage(1)}>
                <ChevronsLeft />
              </Button>
              <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={current <= 1} onClick={() => setPage(current - 1)}>
                <ChevronLeft />
              </Button>
              <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={current >= pages} onClick={() => setPage(current + 1)}>
                <ChevronRight />
              </Button>
              <Button variant="outline" size="icon-sm" aria-label="Last page" disabled={current >= pages} onClick={() => setPage(pages)}>
                <ChevronsRight />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A person's row in the two lists: HR's record, with their account when the Admin looks. */
export const EMPLOYEE_STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: "Active", tone: "good" },
  joining: { label: "New hire", tone: "info" },
  missing: { label: "Incomplete record", tone: "warn" },
  left: { label: "Separated", tone: "bad" },
};
