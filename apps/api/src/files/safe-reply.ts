// What a browser may show as a page of the CRM itself, and what it must only download.
//
// A file a person uploaded is sent back from the CRM's own address, so anything the browser
// *runs* in it (an SVG drawing with a script, a web page) runs signed in as whoever opens it.
// The audit of 22 Dec 2026 (C2) did exactly that: a Marketing attachment approved its sender's
// request in the Team Lead's name. So one guard, on every answer that carries a file:
// - a photo, a PDF, plain text, sound or video opens in the browser as before (none of them can
//   run a script against the CRM);
// - anything else is downloaded, never shown, whatever type its sender claimed;
// - and a photo is boxed in besides, in case a browser ever reads it as something else.

import type { MiddlewareHandler } from "hono";

/** The picture types that are safe to show in the browser. SVG is not one: it can carry a script. */
export const SAFE_PICTURE = /^image\/(jpeg|png|webp|gif|bmp|avif|heic|heif|tiff)$/i;
// Shown as they are: none of these is run by a browser (with "nosniff", plain text stays text).
const PLAIN = /^(application\/pdf|application\/json|text\/plain|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+)$/i;
const BOXED = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

/** Is this a picture a browser can show without running anything? */
export const safePicture = (mime: string) => SAFE_PICTURE.test(mime.trim());

export const safeFileReplies: MiddlewareHandler = async (c, next) => {
  await next();
  const how = c.res.headers.get("content-disposition");
  if (!how) return;
  const type = (c.res.headers.get("content-type") ?? "").split(";")[0]!.trim();
  c.res.headers.set("x-content-type-options", "nosniff");
  if (PLAIN.test(type)) return;
  if (SAFE_PICTURE.test(type)) {
    c.res.headers.set("content-security-policy", BOXED);
    return;
  }
  // Downloads the server makes itself (Excel, CSV, a zip) are already attachments: left as they are.
  if (/^attachment/i.test(how)) {
    c.res.headers.set("content-security-policy", BOXED);
    return;
  }
  c.res.headers.set("content-disposition", how.replace(/^inline/i, "attachment"));
  c.res.headers.set("content-type", "application/octet-stream");
  c.res.headers.set("content-security-policy", BOXED);
};
