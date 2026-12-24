# UI guide: the shadcn admin look and the HR and Admin pages

Status: **agreed as the direction, 23 Dec 2026** (the developer, after the mock). Not built yet.
Plan section 52. The clickable mock is [mocks/hr-admin-people.html](mocks/hr-admin-people.html)
(open it in a browser; it has no server). Teams updating a page may follow this guide; a page
moves over when it is next worked on, not all at once.

## 1. Why

- **Too many menu items.** HR had 30 links and the Admin panel 24. Many were one list cut into
  pages (Employees and New Hires; Seat Assignments and Vacant Seats).
- **Words were ours, not corporate.** "Seat", "Has left", "Login only", "Fill" are replaced by the
  words HR and IT teams already use (section 5).
- **No shared pattern for lists.** Each list had its own tabs and buttons. One data table pattern
  now covers them (section 3).

## 2. Rules for any page

1. **A filter, not a page.** A subset of a list (new hires, vacant, separated) is a filter on that
   list, never a menu item of its own.
2. **Tabs inside, not menu items.** Pages about one thing (Time & Attendance: Today, Timesheets,
   Schedules, Holidays) are tabs of one menu item.
3. **At most 8 menu items per app**, in titled groups (General, People, Organization…).
4. **One primary button per page**, top right (Add employee). Others are outline buttons.
5. **Everyone sees, the server decides.** Show the whole record to everyone allowed to open it;
   what a person can't change shows a lock and who can ("Only HR can change a saved Employee ID").
   The API checks every action; a hidden button is never the guard.
6. **Self-service lives in the account menu** (top right avatar: My payslips, My leave, Request a
   form, My documents), not in a department's sidebar.

## 3. Patterns (shadcn/ui)

**The library (23 Dec 2026, the developer: "yung library ready made na onting patch change na lang
at proper ux pa").** The app uses shadcn/ui itself: its components are in
`apps/web/src/components/ui/` (button, badge, input and NativeSelect, label, separator, checkbox,
card, table, dropdown-menu, dialog, popover, command, tabs, and the data table's FacetedFilter),
built on Radix UI and cmdk. Their colour names (`primary`, `accent`, `muted`, `border`, `sidebar`…)
are set in `src/styles.css` to ours: the brand blue is primary, its tint the accent, slate the
greys, and the dark theme follows. New screens use these; a page moving over swaps its own parts
for them. Badges carry the app's colourful status tones (`good`, `info`, `warn`, `bad`, `grey`).


| Part | How it looks and behaves |
|---|---|
| Sidebar | 256px. Top: company switcher (logo, "2MG Incorporated", the app's name, up-down chevrons). Groups with a small grey title. Item: icon + label, 32px high, the current one on a light grey fill. Bottom: the signed-in user (name, email). |
| Header | 56px. Sidebar toggle, then **Search** with the ⌘K / Ctrl+K hint: one command menu for pages and people. Right: notifications, avatar menu. |
| Page head | Title 24px bold, a one-line grey description under it, buttons on the right. |
| Data table | Toolbar: text filter ("Filter employees..."), **dashed filter buttons** (Status, Department) that open a checklist with counts, Reset, and View (columns) on the right. Rows: a checkbox, the main column with avatar and a second grey line, badges for status, a ••• menu at the end. Footer: "N of M row(s) selected", Rows per page, Page X of Y. |
| Record page | Breadcrumb, avatar, name, status badge, one secondary action (Separate employee). Then a **left sub-menu** (Overview, Employment details, User account, Compensation, Documents, History) and the sections on the right: heading, grey description, a line, then fields in two columns. |
| Field (read view) | Label, a 36px box, an optional grey note under it. Boxes in one row stay level: a note never pushes the box beside it. A long value takes both columns. |
| Badges | Small, rounded, one colour per meaning: green Active, blue New hire, amber Incomplete record / Separation scheduled / Vacant, red Separated / Deactivated, grey Non-employee. The word is always written; colour is never the only signal. |
| Menus and popovers | A row's ••• menu, a filter's checklist and the account menu open **over the page** (fixed, high layer), never inside the table's own box: a table that scrolls sideways would clip them. Near the bottom of the screen they open upward. Scrolling or resizing closes them. |
| Dialog | Centred, dark backdrop, title and one grey line, body, buttons bottom right (Cancel outline, action dark). A flow of steps shows a thin progress bar and "step 2 of 3". |
| Toast | Bottom right, white card: a bold first line, a grey second line. |
| Empty state | "No results." in the table; a page without content yet says what goes there. |

**Look (decided 23 Dec 2026, later):** the free shadcn-admin (github.com/satnaing/shadcn-admin, MIT) is the reference for how things sit and move. Inter, shadcn-admin's corners, slate greys with a neutral highlight on the current menu item; the brand blue for primary buttons, links and focus; the colourful status badges kept. The earlier Poppins decision below is replaced.

**Look (decided 23 Dec 2026).** The patterns above in **Bishnoi One's own colour and font**: Poppins,
the brand blue (#1d9fda) for the primary button and the current menu item, slate greys, white
ground, 1px light borders, 6-16px radius. One look across the app while pages move over; the mock
shows the patterns in neutral greys and Inter only because it was drawn from the template.

## 4. The two apps after the change

**Human Resources (8):** Dashboard · Employees · Requests · Time & Attendance · Payroll ·
Organization · Documents · Reports.

| Menu | Inside | Was |
|---|---|---|
| Employees | Status filter: Active, New hire, Incomplete record, Separation scheduled, Separated; Department filter; Import / Export; Add employee | Employees, New Hires, Import & Export |
| Requests | Leave · Forms · Account access | Leave Requests, Form Requests, Account Requests |
| Time & Attendance | Today · Timesheets (DTR) · Schedules · Holidays | Attendance Today, DTR, Work Schedules, Holidays |
| Payroll | Pay runs · Approvals | Payroll, Pay Approvals |
| Organization | Org chart · **Designations** (with their territory; Vacant filter) · Job titles | Org Chart, Seat Assignments, Vacant Seats, Sales Areas, Job Titles, Sales Channels |
| Reports | HR · Attendance · Custom | HR Reports, Attendance Report, Custom Reports |

Order Approvers stays HR's (PLAN 35: HR sets who approves which Division), as a tab of Organization.
My Workspace moves to the account menu (My payslips, My leave, Request a form, My documents).

**Built 23 Dec (step 1):** both menus, the tabs over each section's pages (`tabbed` in
`apps/web/src/menus.ts`, drawn by `section-tabs.tsx`), and the account menu's own pages. The pages
themselves are unchanged; they move to the new patterns one by one.

**Built 23 Dec (step 2):** Reassign designation (HR, on the employee record: outgoing employee,
successor, review; `POST /api/hr/people/:id/reassign`, `hr/reassign.ts`), the Administrator's
Pending actions with Transfer work email and the Accounts requiring attention on the Admin
Console's Dashboard (`GET /api/admin/pending-actions`, `POST /api/admin/pending-actions/:id/complete`,
`GET /api/admin/attention`; migration 0221), Employees' views as a Status filter, and the
corporate words on Employees, the employee record, Add employee, Separate employee and Users;
the Employee ID required on Add employee (server too), the name in its parts, the record's left
sub-menu, and Users' Type filter (Employees / Non-employee accounts).
Employees' rows have the ••• menu (View profile, Reassign designation, Separate employee).
**23 Dec, later:** the employee record is the mock's (plain head, left sub-menu switching the part, boxed fields, each part's own buttons), for HR and the Administrator alike; the Administrator reads every record and the list.
Still to come: the dashed filter buttons with counts (today a Status dropdown), and Add employee as
a full page with the live summary (today a wide dialog with the same sections).

**Admin Console (7):** Dashboard · Users · Access Control · Security · Audit · Settings · System
Health.

| Menu | Inside | Was |
|---|---|---|
| Dashboard | Figures, **Pending actions** (work email transfers asked by HR), **Accounts requiring attention** (no Employee ID, no user account, email typos) | Overview |
| Users | Status and Type (Employee / Non-employee) filters; ••• View as user, Change work email, Reset password, Sign out of all devices, Reset two-step verification, Deactivate; Add non-employee | Users |
| Access Control | Roles · Assignments · Groups · App access · Data access · Policies · Reviews | Roles, Accessibility, Groups, App access, More rules |
| Security | Password policy · Sessions · Two-step | Security policy |
| Audit | Activity log · Recycle bin | Activity log, Recycle bin |
| Settings | Company · Orders · Customer form · Online pages & mail · Calls | Company details, Orders settings, Customer form, Online pages & mail, Calls |
| System Health | Data checks · Performance | Data checks, Slow screens |

Organization and Company flow leave the Admin menu (HR owns the chart; the CEO reads the flow).

## 5. Words

| Not | Use |
|---|---|
| Seat, place | **Designation** (it carries its territory, customers, open orders, target and work email) |
| Seat Assignments, Vacant Seats, Sales Areas | **Designations** (Vacant filter; territory as a column) |
| Fill, Put a person in | **Assign designation** |
| Replace who sits here | **Reassign designation** (outgoing employee → successor → review) |
| Has left, No longer with us | **Separate employee**; status **Separation scheduled**, then **Separated** |
| Login only | **Non-employee account** |
| Their login, Login email | **User account**, **Work email** |
| Give a login | **Create user account** |
| Hand over the email | **Transfer work email** |
| To do | **Pending actions** |
| Accounts to fix | **Accounts requiring attention** |
| Job | **Employment details** |

## 6. The workflow these pages carry (agreed 22-23 Dec)

1. **The Employee ID is the switch.** With one, the account is an employee and is in HR records;
   without one, it is a non-employee account (an auditor, a shared account), never in headcount,
   payroll or leave, and it can't hold a designation.
2. **Entered once.** HR's Add employee (Employee ID required) or the Admin's Add non-employee.
   HR or the Admin may type the Employee ID on a new record; once saved only HR changes it.
3. **The work email belongs to the designation** (`qc5@getmeds.ph`). Reassign designation moves
   the designation, its territory, customers, open orders, target and work email to the successor
   on the effective date. Everything the outgoing employee did stays under their Employee ID.
4. **HR decides, the Administrator transfers the email.** Reassigning sends a Pending action to the
   Administrator: change the mailbox password in Zoho Mail, then give the successor a temporary
   password here (shown once, changed at first sign-in). Completing it separates the outgoing
   employee.
5. **Who does what (defaults, changeable in Access Control):**

| Action | Admin | HR |
|---|---|---|
| See the whole employee record | ✓ | ✓ |
| Create user account, reset password, sign out, two-step, deactivate | ✓ | Create only |
| Type the Employee ID on a new record | ✓ | ✓ |
| Change a saved Employee ID | — | ✓ (logged) |
| Assign or reassign a designation, separate an employee | ✓ (logged) | ✓ |
| Transfer a work email | ✓ | — |
| Leave, payslips, documents | View | ✓ |

## 7. When you build a page in this style

- Reuse the shared parts (sidebar, page head, data table, record page, dialog, toast); don't draw a
  page's own versions.
- Keep the menu tests green (`apps/web/src/menus.test.ts`): no page of today's menus may be lost,
  only moved into a tab, a filter or the account menu.
- Add a change log line in PLAN.md naming the page that moved over.
