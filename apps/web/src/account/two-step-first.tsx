// The company asks this person's role to use two-step sign-in (the security policy, PLAN 45): before
// anything else opens, they turn it on here (the server refuses the rest until it is on), or sign out.

import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { ME } from "../auth";
import { Button } from "../ui";
import { SetUpTwoStep } from "./two-step";

export function TwoStepFirst() {
  const queries = useQueryClient();
  const navigate = useNavigate();
  const [setting, setSetting] = useState(false);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-ground p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-sm">
        <span className="grid size-11 place-items-center rounded-xl bg-brand/10 text-brand">
          <ShieldCheck className="size-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-lg font-semibold tracking-tight text-slate-900">Turn on two-step sign-in</h1>
        <p className="mt-1.5 text-slate-600">
          Your company asks everyone in your role to sign in with a code from an app on your phone too, so a stolen password
          alone can't open your account. It takes a minute: you need Google Authenticator, Microsoft Authenticator or 1Password.
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="primary" className="flex-1" onClick={() => setSetting(true)}>
            Set it up
          </Button>
          <Button
            onClick={async () => {
              await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
              queries.setQueryData(ME, null);
              navigate("/signin", { replace: true });
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
      {setting && (
        <SetUpTwoStep
          onClose={() => {
            setSetting(false);
            void queries.invalidateQueries({ queryKey: ME });
          }}
        />
      )}
    </div>
  );
}
