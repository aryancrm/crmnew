// The one way the screens talk to the API.

import type { ApiError } from "@2mg/api/types";
import { changeSent } from "./drafts";
import { toastFor } from "./toast";

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly field?: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

/** While the Admin views someone's screen, a change it tries asks for its own password first (a
 *  dialog, account/acting.tsx); confirmed, the change goes on by itself. Reading never asks. */
let askToAct: (() => Promise<boolean>) | null = null;
export function onViewingRefusal(handler: () => Promise<boolean>): () => void {
  askToAct = handler;
  return () => {
    if (askToAct === handler) askToAct = null;
  };
}

export async function api<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH"; body?: unknown } = {},
): Promise<T> {
  try {
    return await send<T>(path, options);
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 403 && error.code === "viewing" && askToAct && (await askToAct()))
      return send<T>(path, options);
    throw error;
  }
}

async function send<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH"; body?: unknown },
): Promise<T> {
  const method = options.method ?? (options.body === undefined ? "GET" : "POST");
  let response: Response;
  const form = options.body instanceof FormData;
  try {
    response = await fetch(path, {
      method,
      credentials: "include",
      // A FormData body (a file upload) sets its own content type.
      headers: options.body === undefined || form ? {} : { "content-type": "application/json" },
      body:
        options.body === undefined
          ? undefined
          : form
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiFailure(
      0,
      "offline",
      "Can't reach the server. Check your connection and try again.",
    );
  }
  const data = (await response.json().catch(() => null)) as (T & Partial<ApiError>) | null;
  if (!response.ok || !data) {
    const error = data?.error;
    throw new ApiFailure(
      response.status,
      error?.code ?? "failed",
      error?.message ?? `The server answered ${response.status}.`,
      error?.field,
      error?.fields,
    );
  }
  toastFor(method, path);
  // A change the server took: the form it came from no longer needs its draft (drafts.ts).
  if (method !== "GET") changeSent();
  return data;
}
