// The sign-in (/signin). The apps first again (10 Dec 2026, the user: "remember the apps in here?
// Bring it back"): each opens its own sign-in (/login/<key>), where the server lets in only a login
// that may open that app. Not sure where to go: "Sign in to your Employee portal" (?portal=1), the
// login ID and password with no app, which lands in the Employee portal (/me) with their apps under
// Workspace; a link they were sent opens instead. The control panel's logins work there too.
//
// The company first (Aryan, 26-27 Nov, put back 19 Dec 2026 after it was taken out on 4 Dec: "when
// we click on sign in, there is a company sign-in, then that company's systems come up"): with
// several companies on the server, a browser not yet inside a company is asked "Sign in to your
// company" (the company's ID, like info@2mginc.com, and its password). The company's ID then sees the
// company's name over its systems; pressing one signs the company's ID out and opens that system's
// own sign-in, the browser staying inside the company. "Sign out of the company" at the foot ends
// it all. Anyone else signing in there goes to their own portal. With one company on the server,
// nothing changes: the systems show at once.

import "@fontsource-variable/inter";
import { ArrowLeft, ArrowRight, ChevronRight, LayoutGrid, UserRoundPlus, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { ME, useMe } from "../auth";
import { useCompany, useInsideCompany } from "../companies";
import { startOf } from "../menus";
import { Avatar } from "./avatar";
import { SignIn, seesGrid } from "./login";

export { seesGrid };
import { forget, useRemembered } from "./remembered";
import { heroLogo } from "../portal/hero-logos";
import { WORKSPACES } from "../workspaces";

const GROUPS = [
  { id: "selling", label: "Selling" },
  { id: "operations", label: "Operations" },
  { id: "office", label: "Office" },
] as const;

export function ChooseSystem() {
  const me = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const [params] = useSearchParams();
  const company = useCompany();
  const inside = useInsideCompany();
  // Add another account (the apps menu's foot, the avatar menu): signed in already, this browser
  // keeps that account beside the one signed in here, to switch between from the avatar menu.
  const adding = params.get("add") === "1" && Boolean(me.data);
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const given = (location.state as { loginId?: string } | null)?.loginId;
  // The accounts this browser used, signed out or expired (5 Dec 2026, "like Google"): picked
  // first, then the password; "Use another account" for an empty form.
  const remembered = useRemembered(null);
  const [chosen, setChosen] = useState<string | null>(given ?? null);
  // The apps, unless the Employee portal's sign-in was asked for, an account is being added, a
  // login ID was handed over or a page is waiting for them.
  const apps = !adding && params.get("portal") !== "1" && !given && from === "/";
  // Signed in as the company's ID: its systems, as on 27 Nov.
  const asCompany = Boolean(me.data && !adding && apps && seesGrid(me.data));
  if (me.data && !adding && !asCompany) return <Navigate to={from !== "/" ? from : startOf(me.data)} replace />;
  if (!me.data && inside === undefined) return null;
  // Several companies and this browser in none yet: the company's sign-in comes first.
  const companyStep = !me.data && !adding && inside === false;
  const choosing = !adding && !companyStep && chosen === null && remembered.length > 0;

  // Out of the company altogether: every account on this browser and the company it remembers; the
  // next person starts at "Sign in to your company".
  async function leaveCompany() {
    await api("/api/auth/leave-company", { method: "POST" }).catch(() => undefined);
    await queries.cancelQueries();
    queries.setQueryData(ME, null);
    await queries.invalidateQueries({ queryKey: ["company"] });
    navigate("/", { replace: true });
  }

  // A system (or the Employee portal) pressed while the company's ID is signed in: it signs out
  // first, the browser staying inside the company, then that sign-in opens.
  async function openAs(to: string) {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    await queries.cancelQueries();
    queries.setQueryData(ME, null);
    navigate(to, { replace: true });
    queries.removeQueries({ predicate: (query) => query.queryKey[0] !== ME[0] && query.queryKey[0] !== "company" });
  }
  const pressed = (to: string) => (event: { preventDefault: () => void }) => {
    if (!asCompany) return;
    event.preventDefault();
    void openAs(to);
  };

  return (
    <main className="flex min-h-dvh flex-col bg-white font-[Poppins_Text,Poppins,sans-serif] text-[#1f2733] lg:h-dvh lg:flex-row lg:overflow-hidden">
      {/* The photo (public/signinimage.png, Aryan 25 Nov), pinned to the top; the logo above, the
          words small at the bottom (Aryan, 25 Nov). */}
      <aside className="relative order-2 flex min-h-[640px] flex-col justify-between gap-6 overflow-hidden bg-[#ff5a00] bg-[url('/signinimage.png')] bg-cover bg-top p-[clamp(1.5rem,3.5vw,3rem)] text-white lg:order-1 lg:min-h-0 lg:w-[45%]">
        <Link to="/" aria-label="Bishnoi One, home" className="flex min-h-11 w-fit items-center rounded-lg">
          <img src="/brand/bishnoi-one-mark.png" alt="" className="size-10 brightness-0 invert" />
        </Link>
        <div className="max-w-md">
          <h2 className="text-[clamp(1.4rem,2vw,1.9rem)] leading-[1.1] font-medium tracking-[-0.03em] [text-shadow:0_1px_12px_rgba(0,0,0,0.35)]">
            One login,
            <br />
            every system.
          </h2>
          <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-white/90 [text-shadow:0_1px_10px_rgba(0,0,0,0.35)]">
            {companyStep
              ? "Sign in with your company's ID. Then pick the system you work in, and sign in there with your own login."
              : "Pick the app you work in, or sign in to your Employee portal: your apps are one click away there."}
          </p>
        </div>
      </aside>

      <section aria-label="Sign in" className="order-1 flex flex-1 flex-col px-6 py-5 lg:order-2 lg:overflow-y-auto lg:px-12 lg:py-8">
        <Link to="/" className="flex min-h-11 w-fit items-center gap-2.5 rounded-lg hover:text-[#c2410c] lg:hidden">
          <img src="/brand/bishnoi-one-mark.png" alt="" className="size-7" />
          <span className="text-[17px] font-semibold tracking-[-0.03em]">Bishnoi One</span>
        </Link>
        <div className={`mx-auto w-full ${apps && !companyStep ? "max-w-[40rem]" : "max-w-[26rem]"} pt-8 pb-10 lg:my-auto`}>
          {adding && me.data && (
            <div className="mb-5 rounded-2xl border border-[#d5d9e1] bg-white px-4 py-3 text-[13px] text-[#4b5260]">
              Adding another account. <b className="text-[#1f2733]">{me.data.name}</b> stays signed in: switch between them from
              your picture at the top.{" "}
              <Link to={startOf(me.data)} className="font-semibold text-[#f36b21] hover:underline">
                Cancel
              </Link>
            </div>
          )}
          {companyStep ? (
            <SignIn key="company" workspace={null} from={from} pickerSlot={null} title="Sign in to your company" companyStep />
          ) : apps ? (
            <div>
              <h1 className="text-[clamp(24px,2.4vw,28px)] leading-tight font-semibold tracking-[-0.03em] text-[#1f2733]">
                {company ? company.name : "Sign in"}
              </h1>
              <p className="mt-1.5 text-[14px] text-[#5b6472]">Choose the app you want to open.</p>
              {/* Not sure where to go: the Employee portal, which lists the apps they may open. */}
              <Link
                to="/signin?portal=1"
                onClick={pressed("/signin?portal=1")}
                className="group mt-5 flex min-h-16 items-center gap-3 rounded-2xl border border-[#f5c7a9] bg-[#fff7f2] px-4 py-3 hover:border-[#f36b21] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]"
              >
                <img src="/brand/bishnoi-one-mark.png" alt="" className="size-9 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[#1f2733] group-hover:text-[#c2410c]">Not sure where to go?</span>
                  <span className="block text-[12.5px] text-[#5b6472]">Sign in to your Employee portal: it lists the apps you may open.</span>
                </span>
                <ArrowRight size={18} aria-hidden="true" className="shrink-0 text-[#c2410c]" />
              </Link>
              <div className="mt-7 grid gap-6">
                {GROUPS.map((group) => (
                  <div key={group.id}>
                    <h2 className="text-[13px] font-semibold tracking-wide text-[#5b6472] uppercase">{group.label}</h2>
                    <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                      {WORKSPACES.filter((one) => one.group === group.id).map((one) => (
                        <li key={one.key}>
                          <Link
                            to={`/login/${one.key}`}
                            onClick={pressed(`/login/${one.key}`)}
                            className="group flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-[#fff7f2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]"
                          >
                            <img src={heroLogo(one.key)} alt="" width={36} height={36} className="size-9 shrink-0 object-contain" />
                            <span className="min-w-0 flex-1">
                              <span className="block text-[14.5px] font-semibold group-hover:text-[#c2410c]">{one.label}</span>
                              <span className="block truncate text-[12.5px] text-[#5b6472]">{one.about}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              {/* Several companies: the way out of this one, for the next person (27 Nov). */}
              {company && (
                <p className="mt-8 border-t border-[#eceef3] pt-2 text-[13px] text-[#5b6472]">
                  <button
                    type="button"
                    onClick={() => void leaveCompany()}
                    className="inline-flex min-h-11 items-center font-semibold text-[#c2410c] hover:underline"
                  >
                    Sign out of the company
                  </button>
                </p>
              )}
            </div>
          ) : choosing ? (
            <div>
              <h1 className="text-[clamp(24px,2.4vw,28px)] leading-tight font-semibold tracking-[-0.03em] text-[#1f2733]">Choose an account</h1>
              <p className="mt-1.5 text-[14px] text-[#5b6472]">Accounts used on this browser.</p>
              <ul className="mt-5 divide-y divide-[#eceef3] overflow-hidden rounded-2xl border border-[#e3e6ec]">
                {remembered.map((one) => (
                  <li key={one.key} className="flex items-center hover:bg-[#f7f8fa]">
                    <button
                      type="button"
                      onClick={() => setChosen(one.login ?? one.email ?? "")}
                      className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left"
                    >
                      <Avatar person={{ id: one.id, name: one.name, photo: null }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold">{one.name}</span>
                        <span className="block truncate text-[12.5px] text-[#5b6472]">{one.email ?? one.title}</span>
                      </span>
                      <span className="shrink-0 text-[12px] text-[#7a8394]">{one.out ? "Signed out" : "Session expired"}</span>
                      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[#b9bfcb]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => forget(one.key)}
                      aria-label={`Remove ${one.name} from this browser`}
                      title="Remove from this browser"
                      className="mr-2 grid size-9 shrink-0 place-items-center rounded-full text-[#9aa1ad] hover:bg-white hover:text-rose-600"
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={() => setChosen("")}
                    className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-[14px] font-semibold hover:bg-[#f7f8fa]"
                  >
                    <span className="grid size-8 place-items-center rounded-full bg-[#f1f3f6]">
                      <UserRoundPlus size={16} aria-hidden="true" />
                    </span>
                    Use another account
                  </button>
                </li>
              </ul>
            </div>
          ) : (
            <SignIn key={chosen ?? "given"} workspace={null} from={from} loginId={chosen ?? given} pickerSlot={null} adding={adding} />
          )}
          {/* The ways back, on one line, apart (10 Dec 2026): another remembered account, the apps. */}
          {!apps && !adding && !companyStep && (
            <nav aria-label="Other ways in" className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-[13px] font-semibold">
              {!choosing && remembered.length > 0 && (
                <button type="button" onClick={() => setChosen(null)} className="inline-flex min-h-11 items-center gap-1.5 text-[#5b6472] hover:text-[#c2410c]">
                  <ArrowLeft size={15} aria-hidden="true" /> Choose another account
                </button>
              )}
              <Link to="/signin" className="inline-flex min-h-11 items-center gap-1.5 text-[#5b6472] hover:text-[#c2410c]">
                <LayoutGrid size={15} aria-hidden="true" /> Back to the apps
              </Link>
            </nav>
          )}
        </div>
      </section>
    </main>
  );
}
