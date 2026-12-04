// A note across a page (Aryan, 27 Nov, after a "Test mode is on" note he gave): light blue, no
// border, rounded; on the left three coloured dots (blue, green, orange) with an outline drawing
// over them, the drawing chosen for what the note is about; a title, a softer line under it, and the
// note's buttons on the right. Every such note in the app uses this one look.

import { ClipboardCheck, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** The note's mark: three dots and the subject's outline drawing over them. */
export function NoticeMark({ icon: Icon, small = false }: { icon: LucideIcon; small?: boolean }) {
  // Small: for a slim strip over the page, as the two-step reminder (Aryan, 2 Dec).
  const box = small ? "size-8" : "size-11";
  return (
    <span aria-hidden="true" className={`relative block ${box} shrink-0`}>
      <svg viewBox="0 0 48 48" className={`absolute inset-0 ${box}`}>
        <circle cx="12" cy="18" r="6" fill="#2563eb" />
        <circle cx="12" cy="31" r="6" fill="#16a34a" />
        <circle cx="20" cy="38" r="5.5" fill="#f97316" />
      </svg>
      <span
        className={`absolute top-0.5 right-0 grid place-items-center bg-[#e8f1fd]/70 ${small ? "size-6 rounded-md" : "size-8 rounded-lg"}`}
      >
        <Icon className={`${small ? "size-5" : "size-7"} text-slate-900`} strokeWidth={small ? 1.8 : 1.9} />
      </span>
    </span>
  );
}

export function Notice({
  title,
  children,
  actions,
  icon = ClipboardCheck,
  className = "",
}: {
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  /** The outline drawing over the dots, for what the note is about (a lucide icon). */
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div role="note" className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-[#e8f1fd] px-5 py-3.5 ${className}`}>
      <NoticeMark icon={icon} />
      {/* The words keep at least 12rem: on a phone the buttons go to their own row below rather
          than squeezing the title into a column a word wide; there they share the row evenly. */}
      <div className="min-w-[12rem] flex-1">
        <div className="text-[15px] font-semibold text-slate-900">{title}</div>
        {children && <div className="mt-0.5 text-sm text-slate-600">{children}</div>}
      </div>
      {actions && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 [&>*]:flex-1 sm:[&>*]:flex-none">{actions}</div>
      )}
    </div>
  );
}
