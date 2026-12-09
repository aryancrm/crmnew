// An app's settings for its screens (PLAN 45): its dropdown lists, which fields are asked or hidden,
// and its rules. Read once and kept for a minute; the Admin's save refreshes it at once.

import { type AppConfig, listOf, type SettingApp } from "@2mg/api/app-settings";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";

export type AppConfigRead = AppConfig & { canManage: boolean };

export const appConfigKey = (app: SettingApp) => ["app-settings", app] as const;

export function useAppConfig(app: SettingApp) {
  return useQuery({
    queryKey: appConfigKey(app),
    queryFn: () => api<AppConfigRead>(`/api/app-settings/${app}`),
    staleTime: 60_000,
  });
}

/** A list's values for a dropdown: the Admin's list once read, else the code's own until then. */
export function choicesOf(config: AppConfig | undefined, list: string, fallback: readonly string[]): string[] {
  if (!config) return [...fallback];
  return listOf(config.options, list).map((one) => one.value);
}

/** What the screen shows for a value (the Admin may rename it on screen). */
export function labelOf(config: AppConfig | undefined, list: string, value: string): string {
  return config?.options.find((one) => one.list === list && one.value === value)?.label || value;
}
