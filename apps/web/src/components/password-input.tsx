// Every password field (26 Dec 2026, the developer: "every password field dapat may ganon"): an
// eye to show or hide what was typed. On a developer's own computer (Vite's dev server only) a
// field asking the signed-in person's own password fills itself with the practice password, as the
// sign-in page's account picker does (VITE_DEV_LOGIN, from apps/api/.env; never in a build).

import { Eye, EyeOff } from "lucide-react";
import { type ComponentProps, useEffect, useState } from "react";
import { cn } from "./ui/utils";

const devPassword = import.meta.env.DEV ? (import.meta.env.VITE_DEV_LOGIN as string | undefined) : undefined;

export function PasswordInput({
  className,
  fillInDev,
  ...props
}: Omit<ComponentProps<"input">, "type"> & {
  /** A field for the person's own password: given the practice password on a developer's computer. */
  fillInDev?: (password: string) => void;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (devPassword && fillInDev && !props.value) fillInDev(devPassword);
    // Once, when the field opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="relative w-full">
      <input {...props} type={shown ? "text" : "password"} className={cn(className, "pr-10")} />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        title={shown ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-1 grid w-9 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        {shown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}
