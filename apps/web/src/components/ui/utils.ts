// shadcn/ui's class helper: joins classes and lets a later Tailwind class win over an earlier one.
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
