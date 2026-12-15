// Home, by who is asking. The Admin and the CEO get the page of apps; the Inventory officer
// starts in Inventory; everyone else gets their own desk: who they are, their area, and only
// the work that is theirs.

import type { MyArea, Overview, StockNews } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Building2, Stethoscope, User, UserPlus } from "lucide-react";
import { Navigate } from "react-router-dom";
import { AdminDashboardPage } from "../admin/dashboard";
import { api } from "../api";
import { onlineDesk, useMe } from "../auth";
import { shownChannel } from "../seat-words";
import { NewsList } from "../inventory/news";
import { RegulatoryHome } from "../regulatory/regulatory";
import { WorkLogPage } from "../hr/work-log";
import { count, Facts, PageHead, Panel, Tile } from "../ui";
import { CeoHomePage } from "../company/ceo-home";
import { HrDeskPage } from "../hr/desk";
import { Attention } from "../inventory/overview";
import { DispatchHome } from "../dispatch/home";
import { ManagementHome } from "../desk/management-home";
import { B2cHome } from "../online/b2c-home";
import { LeadsDesk } from "../online/leads";
import { MedrepHome } from "../sellers/medrep-home";
import { MyKpis } from "../kpis/my-kpis";
import { FieldDayCard } from "../mr/home";
import { FinanceHome } from "../finance/home";
import { TeamSalesPage } from "../team/team";
import { CrmDashboardPage } from "../crm/dashboard";
import { FieldDashboardPage } from "../field/dashboard";
import { TodayPage } from "../field/today";

export function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-PH", {
      hour: "numeric",
      hour12: false,
      timeZone: "Asia/Manila",
    }).format(new Date()),
  );
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export const todayWords = () =>
  new Intl.DateTimeFormat("en-PH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Manila",
  }).format(new Date());

export function Home() {
  const me = useMe().data;
  if (!me) return null;
  // The Admin login's Home is its Overview: users, sign-ins, security and the system (30 Nov).
  if (me.role === "admin") return <AdminDashboardPage />;
  if (me.role === "ceo") return <CeoHomePage />;
  // The CRM's Home is Today (PLAN 49): who needs the seller today.
  if (me.workspace === "crm" && ["medrep", "team_lead", "manager"].includes(me.role)) return <CrmDashboardPage />;
  // Field's Home is its Dashboard (PLAN 50): the field's KPIs, the day's route.
  if (
    (me.workspace === "field" && ["medrep", "team_lead", "manager"].includes(me.role)) ||
    (!me.workspace && me.role === "medrep" && me.field)
  )
    // A field MedRep's Home is Today (15 Dec 2026); their KPIs are on My numbers (/field/numbers).
    return me.role === "medrep" ? <TodayPage /> : <FieldDashboardPage />;
  if (me.role === "team_lead" || me.role === "manager") return <TeamSalesPage />;
  if (me.role === "inventory") return <Navigate to="/inventory/overview" replace />;
  if (me.role === "management") return <ManagementHome />;
  // Finance's Home is the customizable Living Overview dashboard (1 lead card + up to 5 widgets);
  // Orders to check lives inside Sales & Collections at /finance.
  if (me.role === "finance") return <FinanceHome />;
  if (me.role === "dispatch") return <DispatchHome />;
  // The PAP officer's day is their patients' cases (the guarantee letter's road): Home is that list.
  if (me.role === "medrep" && me.channel?.code === "PAP")
    return (
      <div className="space-y-4">
        <div className="mx-auto max-w-screen-2xl space-y-4">
          {/* The PAP MedRep visits too: the day first (Start working, the next visit), as every field rep's Home. */}
          <FieldDayCard />
          <MyKpis />
        </div>
        <LeadsDesk key="pap" desk="pap" />
      </div>
    );
  if (me.role === "medrep") return <MedrepHome />;
  // The B2C CHC starts on their morning pulse and the replies waiting (docs/PLAN.md 16.3).
  if (onlineDesk(me))
    return (
      // The greeting first, then My KPIs, then the day's pulse (My KPIs sat above the greeting).
      // Each My KPIs figure opens the rows it counts, as on a MedRep's Home (the full check,
      // 29 Nov, I1b #5: Orders invoiced, New customers, Orders raised and Orders held opened nothing).
      <B2cHome top={<MyKpis lists />} />
    );
  // HR's Home is People: everyone's record.
  // HR's Home is its dashboard (4 Dec 2026); People is in its menu.
  if (me.role === "hr") return <HrDeskPage />;
  // The office staff's Home is their work log.
  if (me.role === "staff") return <WorkLogPage />;
  if (me.role === "regulatory") return <RegulatoryHome />;
  return <Desk />;
}

function Desk() {
  const me = useMe().data;
  const reviews = me?.role === "management";
  const overview = useQuery({
    queryKey: ["inventory", "overview"],
    queryFn: () => api<Overview>("/api/overview"),
    enabled: Boolean(reviews),
  });
  const news = useQuery({
    queryKey: ["inventory", "news"],
    queryFn: async () => (await api<{ news: StockNews[] }>("/api/stock-news")).news,
    enabled: Boolean(me),
  });
  const area = useQuery({
    queryKey: ["customers", "area"],
    queryFn: () => api<MyArea>("/api/my/area"),
    enabled: Boolean(me?.area),
  });
  if (!me) return null;

  return (
    <div className="mx-auto flex max-w-screen-2xl flex-col gap-4">
      <PageHead title={`${greeting()}, ${me.name.split(" ")[0]}`} sub={todayWords()}>
        <Facts
          rows={[
            [
              "Role",
              me.title && me.title !== me.roleLabel
                ? `${me.roleLabel} · ${me.title}`
                : me.roleLabel,
            ],
            ["Channel", shownChannel(me)],
            ["Area", me.area?.name],
            ["Cities", me.area?.cities.join(", ")],
            [
              "Reports to",
              me.reportsTo
                ? me.reportsTo.title
                  ? `${me.reportsTo.name}, ${me.reportsTo.title}`
                  : me.reportsTo.name
                : null,
            ],
          ]}
        />
      </PageHead>

      {reviews && Boolean(overview.data?.toReview) && (
        <Attention
          to="/customers?review=1"
          tone="warn"
          icon={UserPlus}
          value={overview.data?.toReview as number}
          label="Customers to check"
        />
      )}

      {area.data && me.area && (
        <div className="grid grid-cols-3 gap-3">
          <Tile
            to="/my/area?kind=hospital"
            label="My hospitals"
            value={count(area.data.counts.hospital ?? 0)}
            sub={me.area.name}
            icon={Building2}
          />
          <Tile
            to="/my/area?kind=doctor"
            label="My doctors"
            value={count(area.data.counts.doctor ?? 0)}
            sub="In my area"
            icon={Stethoscope}
          />
          <Tile
            to="/my/area?kind=patient"
            label="My patients"
            value={count(area.data.counts.patient ?? 0)}
            sub="In my area"
            icon={User}
          />
        </div>
      )}

      {news.data && news.data.length > 0 && (
        <Panel title="Stock news" count={news.data.length}>
          <div className="px-5">
            <NewsList news={news.data} />
          </div>
        </Panel>
      )}
    </div>
  );
}
