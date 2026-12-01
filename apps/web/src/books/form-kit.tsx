// Shared structured UI kit for Finance & Books creation screens:
// crisp section cards on a soft slate canvas, top-labeled multi-column grids,
// subtle required asterisks, currency-prefixed tabular money inputs, and segmented controls.

import type { ReactNode } from "react";

export const FIN =
  "h-9 w-full rounded-lg border border-slate-200/90 bg-white px-3 text-[13.5px] text-slate-900 shadow-2xs outline-none transition-colors placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:bg-slate-50 disabled:text-slate-500";

export const FAREA =
  "w-full rounded-lg border border-slate-200/90 bg-white px-3 py-2 text-[13.5px] text-slate-900 shadow-2xs outline-none transition-colors placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:bg-slate-50";

export function FormCanvas({
  children,
  size = "wide",
}: {
  children: ReactNode;
  size?: "compact" | "default" | "wide";
}) {
  const max = size === "compact" ? "max-w-3xl" : size === "default" ? "max-w-4xl" : "max-w-6xl";
  return (
    <div className="min-h-full bg-slate-50/75 px-4 py-5 sm:px-6">
      <div className={`mx-auto space-y-4 ${max}`}>{children}</div>
    </div>
  );
}

export function FormCard({
  title,
  subtitle,
  icon,
  aside,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-5 ${className}`}>
      {(title || aside) && (
        <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-start gap-2.5">
            {icon && (
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-dark">
                {icon}
              </span>
            )}
            <div>
              {title && <h2 className="text-[13.5px] font-semibold text-slate-900">{title}</h2>}
              {subtitle && <p className="text-[11.5px] text-slate-500">{subtitle}</p>}
            </div>
          </div>
          {aside && <div className="shrink-0">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function FormField({
  label,
  required,
  error,
  hint,
  className = "",
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label className="mb-1 block text-[12px] font-medium text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-rose-500" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-[11.5px] text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-[11.5px] font-medium text-rose-700">{error}</p>}
    </div>
  );
}

export function MoneyInput({
  value,
  onChange,
  placeholder = "0.00",
  currency = "₱",
  disabled,
  align = "right",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  currency?: string;
  disabled?: boolean;
  align?: "left" | "right";
}) {
  return (
    <div className="flex h-9 w-full overflow-hidden rounded-lg border border-slate-200/90 bg-white shadow-2xs focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
      <span className="flex shrink-0 items-center border-r border-slate-200/80 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-500 select-none">
        {currency}
      </span>
      <input
        inputMode="decimal"
        disabled={disabled}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-full min-w-0 flex-1 bg-transparent px-3 text-[13.5px] text-slate-900 tabular-nums outline-none placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-500 ${
          align === "right" ? "text-right" : "text-left"
        }`}
      />
    </div>
  );
}

export function Segmented<T extends string | boolean>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`rounded-md px-3 py-1 text-[12px] font-medium transition-all ${
              active ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
