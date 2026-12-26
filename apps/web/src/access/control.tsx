// Access Control in two pages (26 Dec 2026, the developer: the eight tabs "nasobrahan… redundant"):
// App permissions (each app and what it can do, with the ready-made permission sets) and Roles (the
// apps a role opens and its permissions in those apps). A person's extra role or app is on their
// account (the Users list's ••• and the record's head); Assignments, Groups, Data access, Policies
// and Reviews are off the menu, their records kept. Laid out as shadcn-admin's tables: a toolbar,
// a ••• menu per row (Edit, Make a copy, Delete), a dialog to make one, a toast when saved.

import type { AccessPeople, AccessRoleRow, AccessSetRow, AppAccess } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Copy, Ellipsis, LayoutGrid, Lock, Pencil, Plus, Trash2, X } from "lucide-react";
import { type FormEvent, Fragment, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { Input, NativeSelect } from "../components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { Dialog, Field, PageState, Problem, useAction } from "../ui";
import { NewRoleDialog, SetEditor, useRoles } from "./pages";
import { RemoveDialog } from "./remove-dialog";
import { KINDS } from "./set-grid";

/** Built-in roles that never go: the Admin's (sign-in security) and the CEO's (the top). */
const KEPT_ROLES = ["admin", "ceo"];

type Catalogue = { modules: string[]; permissions: { code: string; label: string; module: string; kind: string; fixed: boolean }[] };

function Head({ title, sub, actions }: { title: string; sub: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="text-muted-foreground">{sub}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

function RowMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} onClick={(event) => event.stopPropagation()}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48" onClick={(event) => event.stopPropagation()}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ------------------------------------------------------------------ App permissions

export function AppPermissionsPage() {
  const navigate = useNavigate();
  const catalogue = useQuery({ queryKey: ["access", "permissions"], queryFn: () => api<Catalogue>("/api/access/permissions") });
  const roles = useRoles();
  const [open, setOpen] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [making, setMaking] = useState<{ copyFrom: AccessSetRow | null } | null>(null);
  const [deleting, setDeleting] = useState<AccessSetRow | null>(null);
  if (!catalogue.data) return <PageState query={catalogue} what="the app permissions" />;
  if (!roles.data) return <PageState query={roles} what="the permission sets" />;
  const { modules, permissions } = catalogue.data;
  const data = roles.data;
  const words = find.trim().toLowerCase();
  const sets = data.sets.filter((one) => !one.ownRole && (!words || `${one.label} ${one.description ?? ""}`.toLowerCase().includes(words)));
  const kindOf = (one: AccessSetRow) => (one.preset ? "Preset" : "Custom");

  return (
    <div className="flex flex-col gap-4">
      <Head
        title="App permissions"
        sub="Each app and what can be done in it: view, create, edit, delete, approve. Permission sets are ready-made bundles of them to give a role."
        actions={
          data.can.change ? (
            <Button onClick={() => setMaking({ copyFrom: null })}>
              <Plus /> New permission set
            </Button>
          ) : null
        }
      />
      <Tabs defaultValue="apps">
        <TabsList>
          <TabsTrigger value="apps">Apps</TabsTrigger>
          <TabsTrigger value="sets">Permission sets</TabsTrigger>
        </TabsList>

        <TabsContent value="apps" className="mt-4">
          <div className="overflow-hidden rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-10" />
                  <TableHead>App</TableHead>
                  {KINDS.map((kind) => (
                    <TableHead key={kind.key} className="text-center">
                      {kind.label}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">All</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {modules.map((module) => {
                  const own = permissions.filter((one) => one.module === module);
                  const shown = open === module;
                  return (
                    <Fragment key={module}>
                      <TableRow className="cursor-pointer" onClick={() => setOpen(shown ? null : module)}>
                        <TableCell className="pl-3">{shown ? <ChevronDown className="size-4 text-muted-foreground" /> : <ChevronRight className="size-4 text-muted-foreground" />}</TableCell>
                        <TableCell className="font-medium">{module}</TableCell>
                        {KINDS.map((kind) => {
                          const count = own.filter((one) => one.kind === kind.key).length;
                          return (
                            <TableCell key={kind.key} className="text-center tabular-nums">
                              {count ? count : <span className="text-muted-foreground">—</span>}
                            </TableCell>
                          );
                        })}
                        <TableCell className="text-right tabular-nums">{own.length}</TableCell>
                      </TableRow>
                      {shown && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell />
                          <TableCell colSpan={KINDS.length + 2} className="py-3">
                            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                              {KINDS.filter((kind) => own.some((one) => one.kind === kind.key)).map((kind) => (
                                <div key={kind.key} className="flex flex-col gap-1.5">
                                  <span className="text-xs font-medium text-muted-foreground">{kind.label}</span>
                                  <ul className="flex flex-col gap-1 text-sm">
                                    {own
                                      .filter((one) => one.kind === kind.key)
                                      .map((one) => (
                                        <li key={one.code} className="flex items-center gap-1.5">
                                          {one.label}
                                          {one.fixed && <Lock className="size-3 text-muted-foreground" aria-label="Fixed by the system" />}
                                        </li>
                                      ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">The apps' permissions come with the system. A role gets them through its own permissions or a permission set.</p>
        </TabsContent>

        <TabsContent value="sets" className="mt-4 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <Input type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder="Filter sets..." aria-label="Filter sets" className="h-8 w-[150px] lg:w-[250px]" />
            <span className="text-sm text-muted-foreground">{sets.length} sets</span>
          </div>
          <div className="overflow-hidden rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-5">Name</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Used by</TableHead>
                  <TableHead className="text-right">Permissions</TableHead>
                  <TableHead className="w-14 pr-5">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sets.map((one) => (
                  <TableRow key={one.id} className="cursor-pointer" onClick={() => navigate(`/admin/permission-sets/${one.id}`)}>
                    <TableCell className="pl-5">
                      <span className="block font-medium">{one.label}</span>
                      {one.description && <span className="block max-w-md truncate text-xs text-muted-foreground">{one.description}</span>}
                    </TableCell>
                    <TableCell>
                      <Badge variant={one.preset ? "info" : "violet"}>{kindOf(one)}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{one.roles.map((role) => role.label).join(", ") || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{one.permissions}</TableCell>
                    <TableCell className="pr-5 text-right">
                      <RowMenu label={`Actions for ${one.label}`}>
                        <DropdownMenuItem onSelect={() => navigate(`/admin/permission-sets/${one.id}`)}>
                          <Pencil /> {one.preset ? "View" : "Edit"}
                        </DropdownMenuItem>
                        {data.can.change && (
                          <DropdownMenuItem onSelect={() => setMaking({ copyFrom: one })}>
                            <Copy /> Make a copy
                          </DropdownMenuItem>
                        )}
                        {data.can.change && !one.preset && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(one)}>
                              <Trash2 /> Delete
                            </DropdownMenuItem>
                          </>
                        )}
                      </RowMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {!sets.length && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                      No results.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
      {making && <NewSetDialog copyFrom={making.copyFrom} onClose={() => setMaking(null)} />}
      {deleting && <RemoveDialog target={{ kind: "set", id: deleting.id, label: deleting.label }} onClose={() => setDeleting(null)} onDone={() => setDeleting(null)} />}
    </div>
  );
}

function NewSetDialog({ copyFrom, onClose }: { copyFrom: AccessSetRow | null; onClose: () => void }) {
  const queries = useQueryClient();
  const navigate = useNavigate();
  const action = useAction();
  const [label, setLabel] = useState(copyFrom ? `${copyFrom.label} (copy)` : "");
  async function submit(event: FormEvent) {
    event.preventDefault();
    let made: { id: number } | null = null;
    await action.run(async () => {
      made = await api<{ id: number }>("/api/access/sets", { body: { label, copyFrom: copyFrom?.id ?? null } });
    });
    if (made) {
      await queries.invalidateQueries({ queryKey: ["access"] });
      onClose();
      navigate(`/admin/permission-sets/${(made as { id: number }).id}`);
    }
  }
  return (
    <Dialog title={copyFrom ? `Copy ${copyFrom.label}` : "New permission set"} sub="Name it; you pick its permissions next." onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Name" error={action.at("label")}>
          {(props) => <input {...props} autoFocus required value={label} onChange={(event) => setLabel(event.target.value)} className="field" placeholder="Night shift stock" />}
        </Field>
        <Problem message={action.general(["label"])} />
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={action.busy}>
            {action.busy ? "Saving…" : copyFrom ? "Make the copy" : "Create"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Roles

export function RolesListPage() {
  const navigate = useNavigate();
  const query = useRoles();
  const [find, setFind] = useState("");
  const [making, setMaking] = useState<{ from?: string } | null>(null);
  const [removing, setRemoving] = useState<AccessRoleRow | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the roles" />;
  const words = find.trim().toLowerCase();
  const list = data.roles.filter((one) => !words || `${one.label} ${one.code} ${one.description ?? ""}`.toLowerCase().includes(words));
  return (
    <div className="flex flex-col gap-4">
      <Head
        title="Roles"
        sub="Each job's apps and what it may do in them. People get their role from their designation; an extra one is given on their account."
        actions={
          data.can.change ? (
            <Button onClick={() => setMaking({})}>
              <Plus /> New role
            </Button>
          ) : null
        }
      />
      <div className="flex items-center justify-between gap-3">
        <Input type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder="Filter roles..." aria-label="Filter roles" className="h-8 w-[150px] lg:w-[250px]" />
        <span className="text-sm text-muted-foreground">{list.length} roles</span>
      </div>
      <div className="overflow-hidden rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5">Role</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Permission sets</TableHead>
              <TableHead className="text-right">People</TableHead>
              <TableHead className="text-right">Permissions</TableHead>
              <TableHead className="w-14 pr-5">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((one) => (
              <TableRow key={one.code} className="cursor-pointer" onClick={() => navigate(`/admin/roles/${one.code}`)}>
                <TableCell className="pl-5">
                  <span className="block font-medium">{one.label}</span>
                  {one.description && <span className="block max-w-md truncate text-xs text-muted-foreground">{one.description}</span>}
                </TableCell>
                <TableCell>
                  <Badge variant={one.system ? "grey" : "violet"}>{one.system ? "System" : "Custom"}</Badge>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {one.sets
                      .filter((set) => !set.own)
                      .map((set) => (
                        <Badge key={set.id} variant="outline">
                          {set.label}
                        </Badge>
                      ))}
                    {!one.sets.some((set) => !set.own) && <span className="text-muted-foreground">Own permissions only</span>}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{one.people.seat + one.people.given}</TableCell>
                <TableCell className="text-right tabular-nums">{one.permissions}</TableCell>
                <TableCell className="pr-5 text-right">
                  <RowMenu label={`Actions for ${one.label}`}>
                    <DropdownMenuItem onSelect={() => navigate(`/admin/roles/${one.code}`)}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                    {data.can.change && (
                      <DropdownMenuItem onSelect={() => setMaking({ from: `role:${one.code}` })}>
                        <Copy /> Make a copy
                      </DropdownMenuItem>
                    )}
                    {data.can.change && !KEPT_ROLES.includes(one.code) && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(one)}>
                          <Trash2 /> Delete
                        </DropdownMenuItem>
                      </>
                    )}
                  </RowMenu>
                </TableCell>
              </TableRow>
            ))}
            {!list.length && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                  No results.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {making && <NewRoleDialog data={data} from={making.from} onClose={() => setMaking(null)} />}
      {removing && (
        <RemoveDialog
          target={{ kind: "role", code: removing.code, label: removing.label }}
          roles={data.roles.map((one) => ({ code: one.code, label: one.label }))}
          onClose={() => setRemoving(null)}
          onDone={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

export function RoleDetailPage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const query = useRoles();
  const apps = useQuery({ queryKey: ["admin", "apps"], queryFn: () => api<AppAccess>("/api/admin/apps"), retry: false });
  const action = useAction();
  const [adding, setAdding] = useState("");
  const [giving, setGiving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [retiring, setRetiring] = useState(false);
  const data = query.data;
  if (!data) return <PageState query={query} what="the role" />;
  const role = data.roles.find((one) => one.code === code);
  if (!role) return <PageState query={{ ...query, isError: true, error: new Error("No such role.") } as never} what="the role" />;
  const own = role.sets.find((one) => one.own);
  const added = role.sets.filter((one) => !one.own);
  const others = data.sets.filter((one) => !role.sets.some((set) => set.id === one.id) && !one.ownRole);
  const link = (setId: number, on: boolean) =>
    action.run(async () => {
      await api(`/api/access/roles/${role.code}/sets`, { body: { setId, on } });
      await queries.invalidateQueries({ queryKey: ["access"] });
    });
  const appData = apps.data;
  const builtIn = appData?.apps.filter((app) => app.roles.includes(role.code)) ?? [];
  const given = appData?.grants.filter((grant) => grant.to.kind === "role" && grant.to.id === role.code) ?? [];
  const takeBack = (id: number) =>
    action.run(async () => {
      await api(`/api/admin/apps/${id}/end`, { body: { reason: `Taken off the role ${role.label}` } });
      await queries.invalidateQueries({ queryKey: ["admin", "apps"] });
    });

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Where you are" className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Link to="/admin/roles" className="hover:text-foreground">
          Roles
        </Link>
        <ChevronRight size={14} aria-hidden="true" />
        <span className="text-foreground">{role.label}</span>
      </nav>
      <Head
        title={role.label}
        sub={role.description ?? (role.system ? "One of the system's roles: people get it from their designation." : "A custom role: people get it when it's given on their account.")}
        actions={
          data.can.change ? (
            <RowMenu label={`Actions for ${role.label}`}>
              <DropdownMenuItem onSelect={() => setCopying(true)}>
                <Copy /> Make a copy
              </DropdownMenuItem>
              {!KEPT_ROLES.includes(role.code) && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setRetiring(true)}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </>
              )}
            </RowMenu>
          ) : null
        }
      />
      <Problem message={action.problem?.message} />

      {/* The apps it opens: built in for the role, or given to it by the Admin. */}
      {appData && (
        <Card>
          <CardHeader>
            <CardTitle>Apps</CardTitle>
            <CardDescription>The apps people with this role can open.</CardDescription>
            {appData.can.change && (
              <CardAction>
                <Button variant="outline" size="sm" onClick={() => setGiving(true)}>
                  <Plus /> Add an app
                </Button>
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            <ul className="flex flex-wrap gap-2">
              {builtIn.map((app) => (
                <li key={app.key} className="flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm">
                  <LayoutGrid className="size-4 text-muted-foreground" aria-hidden="true" />
                  {app.label}
                  <Badge variant="grey">Built in</Badge>
                </li>
              ))}
              {given.map((grant) => (
                <li key={grant.id} className="flex items-center gap-2 rounded-md border border-border py-1.5 pr-1.5 pl-3 text-sm">
                  <LayoutGrid className="size-4 text-muted-foreground" aria-hidden="true" />
                  {grant.appLabel}
                  {appData.can.change && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Take ${grant.appLabel} off ${role.label}`} disabled={action.busy} onClick={() => void takeBack(grant.id)}>
                      <X />
                    </Button>
                  )}
                </li>
              ))}
              {!builtIn.length && !given.length && <li className="text-sm text-muted-foreground">No app yet.</li>}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Permission sets</CardTitle>
          <CardDescription>Ready-made bundles this role holds, on top of its own permissions below.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <ul className="flex flex-wrap gap-2">
            {added.map((set) => (
              <li key={set.id} className="flex items-center gap-1 rounded-md border border-border py-1 pr-1 pl-3 text-sm">
                <Link to={`/admin/permission-sets/${set.id}`} className="hover:underline">
                  {set.label}
                </Link>
                {set.preset && <Badge variant="info">Preset</Badge>}
                {data.can.change && (
                  <Button variant="ghost" size="icon-sm" aria-label={`Take ${set.label} off ${role.label}`} disabled={action.busy} onClick={() => void link(set.id, false)}>
                    <X />
                  </Button>
                )}
              </li>
            ))}
            {!added.length && <li className="text-sm text-muted-foreground">None: only its own permissions.</li>}
          </ul>
          {data.can.change && others.length > 0 && (
            <div className="flex max-w-md gap-2">
              <NativeSelect value={adding} onChange={(event) => setAdding(event.target.value)} aria-label="Add a permission set">
                <option value="">Add a permission set…</option>
                {others.map((set) => (
                  <option key={set.id} value={set.id}>
                    {set.label}
                    {set.preset ? " (preset)" : ""}
                  </option>
                ))}
              </NativeSelect>
              <Button disabled={!adding || action.busy} onClick={() => void link(Number(adding), true).then(() => setAdding(""))}>
                Add
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {own && (
        <Card>
          <CardHeader>
            <CardTitle>Its own permissions</CardTitle>
            <CardDescription>What this role may do in each app. Tick, then save.</CardDescription>
          </CardHeader>
          <CardContent>
            <SetEditor id={String(own.id)} inline />
          </CardContent>
        </Card>
      )}

      {giving && appData && (
        <GiveAppDialog
          apps={appData.apps.filter((app) => !app.roles.includes(role.code) && !given.some((grant) => grant.app === app.key))}
          to={{ role: role.code }}
          who={role.label}
          onClose={() => setGiving(false)}
        />
      )}
      {copying && <NewRoleDialog data={data} from={`role:${role.code}`} onClose={() => setCopying(false)} />}
      {retiring && (
        <RemoveDialog
          target={{ kind: "role", code: role.code, label: role.label }}
          roles={data.roles.map((one) => ({ code: one.code, label: one.label }))}
          onClose={() => setRetiring(false)}
          onDone={() => navigate("/admin/roles")}
        />
      )}
    </div>
  );
}

/** Adds an app to a role or a person (the server keeps who may). */
export function GiveAppDialog({
  apps,
  to,
  who,
  onClose,
}: {
  apps: AppAccess["apps"];
  to: { role: string } | { personId: number };
  who: string;
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const [app, setApp] = useState(apps[0]?.key ?? "");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      await api("/api/admin/apps", { body: { app, ...to } });
      await queries.invalidateQueries({ queryKey: ["admin", "apps"] });
    });
    if (ok) onClose();
  }
  return (
    <Dialog title="Add an app" sub={`An app ${who} can open, on top of their own.`} onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {apps.length ? (
          <Field label="App">
            {(props) => (
              <NativeSelect {...props} value={app} onChange={(event) => setApp(event.target.value)}>
                {apps.map((one) => (
                  <option key={one.key} value={one.key}>
                    {one.label}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : (
          <p className="text-sm text-muted-foreground">Every app is already open to {who}.</p>
        )}
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={action.busy || !apps.length}>
            {action.busy ? "Saving…" : "Add"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ one person's extra access

/** A person's access on top of their designation's role: extra roles and extra apps (in place of
 *  the Assignments and App access pages). Opened from their account's ••• menu. */
export function PersonAccessDialog({ person, onClose }: { person: { id: number; name: string; email: string | null }; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const people = useQuery({
    queryKey: ["access", "people", person.email ?? person.name],
    queryFn: () => api<AccessPeople>(`/api/access/people?q=${encodeURIComponent(person.email ?? person.name)}`),
  });
  const apps = useQuery({ queryKey: ["admin", "apps"], queryFn: () => api<AppAccess>("/api/admin/apps"), retry: false });
  const [role, setRole] = useState("");
  const [reason, setReason] = useState("");
  const [givingApp, setGivingApp] = useState(false);
  const one = people.data?.people.find((row) => row.personId === person.id);
  const refresh = () => queries.invalidateQueries({ queryKey: ["access"] });
  const giveRole = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await api(`/api/access/people/${person.id}/roles`, { body: { role, reason, scope: null } });
      setRole("");
      setReason("");
      await refresh();
    });
  };
  const endRole = (id: number) =>
    action.run(async () => {
      await api(`/api/access/grants/${id}/end`, { body: { reason: "Taken back on their account" } });
      await refresh();
    });
  const endApp = (id: number) =>
    action.run(async () => {
      await api(`/api/admin/apps/${id}/end`, { body: { reason: "Taken back on their account" } });
      await queries.invalidateQueries({ queryKey: ["admin", "apps"] });
    });
  const theirApps = apps.data?.grants.filter((grant) => grant.to.kind === "person" && grant.to.id === String(person.id)) ?? [];
  const canRoles = Boolean(people.data?.can.change);
  const roleChoices = (people.data?.roles ?? []).filter((row) => row.code !== one?.seatRole && !one?.given.some((grant) => grant.role === row.code));

  return (
    <Dialog title={`Access for ${person.name}`} sub="On top of what their designation gives. Every change is in the Audit." onClose={onClose} busy={action.busy} wide>
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-3">
          <div>
            <h3 className="text-sm font-semibold">Roles</h3>
            <p className="text-sm text-muted-foreground">
              From their designation: <span className="font-medium text-foreground">{one?.seatRoleLabel ?? "…"}</span>
            </p>
          </div>
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {(one?.given ?? []).map((grant) => (
              <li key={grant.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{grant.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {grant.scope}
                    {grant.reason ? ` · ${grant.reason}` : ""}
                  </span>
                </span>
                {canRoles && (
                  <Button variant="ghost" size="sm" disabled={action.busy} onClick={() => void endRole(grant.id)}>
                    Take back
                  </Button>
                )}
              </li>
            ))}
            {one && !one.given.length && <li className="px-3 py-2 text-sm text-muted-foreground">No extra role.</li>}
            {!one && <li className="px-3 py-2 text-sm text-muted-foreground">{people.isPending ? "Reading…" : "Not found."}</li>}
          </ul>
          {canRoles && one && (
            <form onSubmit={giveRole} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <NativeSelect value={role} onChange={(event) => setRole(event.target.value)} aria-label="Extra role" required>
                <option value="">Give an extra role…</option>
                {roleChoices.map((row) => (
                  <option key={row.code} value={row.code}>
                    {row.label}
                  </option>
                ))}
              </NativeSelect>
              <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why (for the Audit)" aria-label="Why" required minLength={3} />
              <Button type="submit" disabled={action.busy || !role}>
                Give
              </Button>
            </form>
          )}
        </section>

        {apps.data && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Extra apps</h3>
                <p className="text-sm text-muted-foreground">Apps they can open besides their role's.</p>
              </div>
              {apps.data.can.change && (
                <Button variant="outline" size="sm" onClick={() => setGivingApp(true)}>
                  <Plus /> Add an app
                </Button>
              )}
            </div>
            <ul className="flex flex-wrap gap-2">
              {theirApps.map((grant) => (
                <li key={grant.id} className="flex items-center gap-2 rounded-md border border-border py-1.5 pr-1.5 pl-3 text-sm">
                  <LayoutGrid className="size-4 text-muted-foreground" aria-hidden="true" />
                  {grant.appLabel}
                  {apps.data?.can.change && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Take ${grant.appLabel} back`} disabled={action.busy} onClick={() => void endApp(grant.id)}>
                      <X />
                    </Button>
                  )}
                </li>
              ))}
              {!theirApps.length && <li className="text-sm text-muted-foreground">No extra app.</li>}
            </ul>
          </section>
        )}
        <Problem message={action.problem?.message} />
        <div className="flex justify-end border-t border-border pt-4">
          <Button variant="outline" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
      {givingApp && apps.data && (
        <GiveAppDialog
          apps={apps.data.apps.filter((app) => !theirApps.some((grant) => grant.app === app.key))}
          to={{ personId: person.id }}
          who={person.name}
          onClose={() => setGivingApp(false)}
        />
      )}
    </Dialog>
  );
}
