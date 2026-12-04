// The one sign-in (4 Dec 2026, replacing the 26-27 Nov systems grid): anyone signs in here with
// their own login ID and password, and lands in their portal (/me), where the apps they may open are
// listed under Workspace; a link they were sent opens instead. A desk's shared screen still signs in
// on its desk's page (/login/management, /login/finance, /login/dispatch). The control panel's
// logins work here too (they open /control).

import "@fontsource-variable/inter";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useMe } from "../auth";
import { startOf } from "../menus";
import { SignIn } from "./login";

export function ChooseSystem() {
  const me = useMe();
  const location = useLocation();
  const [params] = useSearchParams();
  // Add another account (the apps menu's foot, the avatar menu): signed in already, this browser
  // keeps that account beside the one signed in here, to switch between from the avatar menu.
  const adding = params.get("add") === "1" && Boolean(me.data);
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  if (me.data && !adding) return <Navigate to={from !== "/" ? from : startOf(me.data)} replace />;

  return (
    <main className="flex min-h-dvh flex-col bg-white font-[Inter_Variable,Inter,sans-serif] text-[#1f2733] lg:h-dvh lg:flex-row lg:overflow-hidden">
      {/* The photo (public/signinimage.png, Aryan 25 Nov), pinned to the top; the logo above, the
          words small at the bottom (Aryan, 25 Nov). */}
      <aside className="relative order-2 flex min-h-[640px] flex-col justify-between gap-6 overflow-hidden bg-[#ff5a00] bg-[url('/signinimage.png')] bg-cover bg-top p-[clamp(1.5rem,3.5vw,3rem)] text-white lg:order-1 lg:min-h-0 lg:w-[45%]">
        <Link to="/" aria-label="Bishnoi One, home" className="flex min-h-11 w-fit items-center rounded-lg">
          <img src="/brand/bishnoi-one-mark.png" alt="" className="size-10 brightness-0 invert" />
        </Link>
        <div className="max-w-md">
          <h2 className="text-[clamp(1.4rem,2vw,1.9rem)] leading-[1.1] font-semibold tracking-[-0.03em] [text-shadow:0_1px_12px_rgba(0,0,0,0.35)]">
            One login,
            <br />
            every system.
          </h2>
          <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-white/90 [text-shadow:0_1px_10px_rgba(0,0,0,0.35)]">
            Sign in with your own login. You land in your portal, with your apps one click away.
          </p>
        </div>
      </aside>

      <section aria-label="Sign in" className="order-1 flex flex-1 flex-col px-6 py-5 lg:order-2 lg:overflow-y-auto lg:px-12 lg:py-8">
        <Link to="/" className="flex min-h-11 w-fit items-center gap-2.5 rounded-lg hover:text-[#c2410c] lg:hidden">
          <img src="/brand/bishnoi-one-mark.png" alt="" className="size-7" />
          <span className="text-[17px] font-semibold tracking-[-0.03em]">Bishnoi One</span>
        </Link>
        <div className="mx-auto w-full max-w-[26rem] pt-8 pb-10 lg:my-auto">
          {adding && me.data && (
            <div className="mb-5 rounded-2xl border border-[#d5d9e1] bg-white px-4 py-3 text-[13px] text-[#4b5260]">
              Adding another account. <b className="text-[#1f2733]">{me.data.name}</b> stays signed in: switch between them from
              your picture at the top.{" "}
              <Link to={startOf(me.data)} className="font-semibold text-[#f36b21] hover:underline">
                Cancel
              </Link>
            </div>
          )}
          <SignIn
            workspace={null}
            from={from}
            loginId={(location.state as { loginId?: string } | null)?.loginId}
            pickerSlot={null}
            adding={adding}
          />
        </div>
      </section>
    </main>
  );
}
