// The HR Portal's own Word forms (the user, 22 Dec: "fetch those to apply in Bishnoi One"): each
// form is written from the HR Portal's template (assets/hr-forms, copied from its
// templates/formRequests) with what the person typed and the e-signatures in force when each
// signer signed: the person when filing, the superior or HR when deciding. Before sending, the
// person sees it as a preview (nothing saved); after, anyone who may read the form downloads it.
// Ported from the HR Portal's lib/formRequestDocGenerator.js and lib/pngInk.js: the same template
// fields, the same signature size and place (just above the printed name, centred in its box).
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";
import sharp from "sharp";
import { type Database, rows } from "../db/index";
import type { EodActivity, FormDetails, FormInput, FormKind, IncidentDetails, Me } from "../types";
import { readForm } from "./forms";
import { OT_TYPES } from "./leave-rules";
import { departmentOf, formPaper, signatureAt } from "./print";
import { sql } from "drizzle-orm";

const TEMPLATES = new URL("../../assets/hr-forms/", import.meta.url);
const COMPANY_NAME = "2MG Incorporated";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const FORM_FILES: Record<FormKind, string> = {
  ob: "OB_template.docx",
  wfh: "WFH_template.docx",
  eod: "EOD_template.docx",
  incident: "IncidentReport_template.docx",
  ot: "Overtime_template.docx",
};
export const FORM_LABELS: Record<FormKind, string> = {
  ob: "Official Business",
  wfh: "Work From Home",
  eod: "Daily Accomplishment Report",
  incident: "Incident Report",
  ot: "Overtime Form",
};

/** "Dec 22, 2026", as the HR Portal dates its forms. */
const fmtDay = (day: string) =>
  new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
/** A moment's Manila day, "Dec 22, 2026". */
const fmtMoment = (at: string) =>
  new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
const clock = (time: string | null | undefined) => {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const hoursWords = (minutes: number) => {
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} ${h === 1 ? "hour" : "hours"}`;
};
const glyph = (checked: boolean) => (checked ? "☒" : "☐");
const padRows = <T>(list: T[], n: number, blank: T) => [...list, ...Array(Math.max(0, n - list.length)).fill(blank)];

// ── Signature pictures (the HR Portal's lib/pngInk.js and placeImage) ──────────────────────────

/** Where the ink is in a signature PNG: the box around every pixel that is not blank. */
function pngInkBox(buf: Buffer) {
  try {
    if (buf.length < 24 || buf.readUInt32BE(12) !== 0x49484452) return null;
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    const depth = buf[24];
    const type = buf[25] as number;
    const interlace = buf[28];
    if (depth !== 8 || interlace !== 0 || ![0, 2, 3, 4, 6].includes(type)) return null;
    const chunks: Buffer[] = [];
    let palette: Buffer | null = null;
    let trns: Buffer | null = null;
    for (let p = 8; p < buf.length; ) {
      const len = buf.readUInt32BE(p);
      const kind = buf.toString("ascii", p + 4, p + 8);
      const body = buf.subarray(p + 8, p + 8 + len);
      if (kind === "IDAT") chunks.push(body);
      else if (kind === "PLTE") palette = body;
      else if (kind === "tRNS") trns = body;
      else if (kind === "IEND") break;
      p += 12 + len;
    }
    const raw = inflateSync(Buffer.concat(chunks));
    const bpp = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type] as number;
    const stride = w * bpp;
    const cur = Buffer.alloc(stride);
    const prev = Buffer.alloc(stride);
    let left = w;
    let top = h;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)];
      const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? (cur[i - bpp] as number) : 0;
        const b = prev[i] as number;
        const c = i >= bpp ? (prev[i - bpp] as number) : 0;
        let v = line[i] as number;
        if (f === 1) v += a;
        else if (f === 2) v += b;
        else if (f === 3) v += (a + b) >> 1;
        else if (f === 4) {
          const pp = a + b - c;
          const pa = Math.abs(pp - a);
          const pb = Math.abs(pp - b);
          const pc = Math.abs(pp - c);
          v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
        cur[i] = v & 255;
      }
      for (let x = 0; x < w; x++) {
        const o = x * bpp;
        let r: number;
        let g: number;
        let bl: number;
        let al = 255;
        if (type === 6) {
          r = cur[o] as number;
          g = cur[o + 1] as number;
          bl = cur[o + 2] as number;
          al = cur[o + 3] as number;
        } else if (type === 2) {
          r = cur[o] as number;
          g = cur[o + 1] as number;
          bl = cur[o + 2] as number;
        } else if (type === 4) {
          r = g = bl = cur[o] as number;
          al = cur[o + 1] as number;
        } else if (type === 0) {
          r = g = bl = cur[o] as number;
        } else {
          const k = cur[o] as number;
          r = palette?.[k * 3] ?? 0;
          g = palette?.[k * 3 + 1] ?? 0;
          bl = palette?.[k * 3 + 2] ?? 0;
          al = trns && k < trns.length ? (trns[k] as number) : 255;
        }
        if (al > 40 && (r + g + bl) / 3 < 200) {
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          if (y > bottom) bottom = y;
        }
      }
      cur.copy(prev);
    }
    if (right < 0) return null;
    return { w, h, left, top, right: right + 1, bottom: bottom + 1 };
  } catch {
    return null;
  }
}

const EMU_PER_INCH = 914400;
const EMU_PER_TWIP = 635;
const LINE_EMU = 0.2 * EMU_PER_INCH;
const SIG_MAX = { w: 1.8 * EMU_PER_INCH, h: 0.6 * EMU_PER_INCH };
/** Every signature's ink is drawn the same height; a very long one is narrowed to fit its box. */
const SIG_INK_H = 0.42 * EMU_PER_INCH;
/** In lines from the top of the signature line: the printed name below stays readable. */
const SIG_BOTTOM = 0.9;

function pngSize(buf: Buffer) {
  if (buf.length < 24 || buf.readUInt32BE(12) !== 0x49484452) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

/** Size and crop for a signature: blank margins cropped off, ink a uniform height. */
function signatureFit(png: Buffer, maxW: number) {
  const ink = pngInkBox(png);
  if (!ink) {
    const size = pngSize(png);
    if (!size) return null;
    const scale = Math.min(SIG_MAX.w / size.w, SIG_MAX.h / size.h);
    return { cx: Math.round(size.w * scale), cy: Math.round(size.h * scale), crop: "" };
  }
  const iw = ink.right - ink.left;
  const ih = ink.bottom - ink.top;
  const width = Math.min(SIG_MAX.w, maxW || SIG_MAX.w);
  const scale = Math.min(SIG_INK_H / ih, width / iw);
  const pct = (n: number, of: number) => Math.round((n / of) * 100000);
  const crop = `<a:srcRect l="${pct(ink.left, ink.w)}" t="${pct(ink.top, ink.h)}" r="${pct(ink.w - ink.right, ink.w)}" b="${pct(ink.h - ink.bottom, ink.h)}"/>`;
  return { cx: Math.round(iw * scale), cy: Math.round(ih * scale), crop };
}

/** Text width of the table cell around `at`, in EMU, or 0 when it cannot tell. */
function cellTextWidth(xml: string, at: number) {
  const start = Math.max(xml.lastIndexOf("<w:tc>", at), xml.lastIndexOf("<w:tc ", at));
  if (start < 0) return 0;
  const cell = xml.slice(start, at);
  const w = /<w:tcW (?=[^>]*w:type="dxa")[^>]*w:w="(\d+)"/.exec(cell);
  if (!w) return 0;
  const tbl = xml.slice(xml.lastIndexOf("<w:tbl>", at), start);
  const margin = (side: string) => {
    const own = new RegExp(`<w:tcMar>(?:(?!</w:tcMar>).)*<w:${side} w:w="(\\d+)"`).exec(cell);
    const shared = new RegExp(`<w:tblCellMar>(?:(?!</w:tblCellMar>).)*<w:${side} w:w="(\\d+)"`).exec(tbl);
    return Number((own ?? shared)?.[1] ?? 108);
  };
  return Math.max(0, Number(w[1]) - margin("left") - margin("right")) * EMU_PER_TWIP;
}

let imageSeq = 0;
/** Swaps a marker word for the signature picture, floating just above the printed name. */
function placeImage(zip: PizZip, marker: string, png: Buffer) {
  const size = pngSize(png);
  const docPath = "word/document.xml";
  let xml = zip.file(docPath)?.asText() ?? "";
  const run = new RegExp(`<w:r>(?:<w:rPr>(?:(?!</w:rPr>).)*</w:rPr>)?<w:t[^>]*>${marker}</w:t></w:r>`);
  if (!size || !run.test(xml)) return;
  const cellW = cellTextWidth(xml, xml.search(run));
  const fit = signatureFit(png, cellW);
  if (!fit) return;
  const { cx, cy } = fit;
  const n = ++imageSeq;
  const rid = `rIdSig${n}`;
  const media = `media/signature_${n}.png`;
  zip.file(`word/${media}`, png);
  const relsPath = "word/_rels/document.xml.rels";
  zip.file(
    relsPath,
    (zip.file(relsPath)?.asText() ?? "").replace(
      "</Relationships>",
      `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${media}"/></Relationships>`,
    ),
  );
  const typesPath = "[Content_Types].xml";
  const types = zip.file(typesPath)?.asText() ?? "";
  if (!types.includes('Extension="png"'))
    zip.file(typesPath, types.replace(/(<Types[^>]*>)/, '$1<Default Extension="png" ContentType="image/png"/>'));
  // Centred by offset (the in-app preview ignores align); the space above the line moves to a
  // blank line of the same height, so Word and the preview measure from the same place.
  const left = cellW ? Math.round((cellW - cx) / 2) : 0;
  const at0 = xml.search(run);
  const p0 = Math.max(xml.lastIndexOf("<w:p>", at0), xml.lastIndexOf("<w:p ", at0));
  const gap = /<w:spacing ([^>]*)w:before="(\d+)"/.exec(xml.slice(p0, at0));
  const need = Math.ceil((cy - SIG_BOTTOM * LINE_EMU) / EMU_PER_TWIP) + 60;
  const room = Math.max(Number(gap?.[2] ?? 0), need);
  const spacer = `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${room}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>`;
  const headXml = gap ? xml.slice(p0, at0).replace(gap[0], `<w:spacing ${gap[1]}w:before="0"`) : xml.slice(p0, at0);
  xml = xml.slice(0, p0) + spacer + headXml + xml.slice(at0);
  const top = Math.round(SIG_BOTTOM * LINE_EMU - cy);
  const open =
    '<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">' +
    `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>${left}</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="line"><wp:posOffset>${top}</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>`;
  const drawing =
    `<w:r><w:drawing>${open}<wp:docPr id="${9000 + n}" name="Signature ${n}"/>` +
    '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${9000 + n}" name="signature_${n}.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rid}"/>${fit.crop}<a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    "</a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>";
  // Keep the signature line and the name on one page.
  const at = xml.search(run);
  const pStart = Math.max(xml.lastIndexOf("<w:p>", at), xml.lastIndexOf("<w:p ", at));
  const pPr = xml.indexOf("<w:pPr>", pStart);
  if (pStart >= 0 && pPr >= 0 && pPr < at && !xml.slice(pPr, at).includes("<w:keepLines")) {
    const lead = (/^(?:<w:pStyle [^>]*\/>)?(?:<w:keepNext\/>)?/.exec(xml.slice(pPr + 7))?.[0] ?? "").length;
    const cut = pPr + 7 + lead;
    xml = `${xml.slice(0, cut)}<w:keepLines/>${xml.slice(cut)}`;
  }
  xml = xml.replace(run, drawing);
  zip.file(docPath, xml);
}

type Sign = { name: string; date: string; png: Buffer | null } | null;

/** The template's signature fields and pictures, for the boxes it has. */
function signatureFields(signers: Record<string, Sign>) {
  const fields: Record<string, string> = {};
  const images: Record<string, Buffer> = {};
  for (const [who, one] of Object.entries(signers)) {
    const marker = `SIGIMG_${who.toUpperCase()}`;
    if (one?.png) images[marker] = one.png;
    fields[`${who}_sig`] = one?.png ? marker : "";
    fields[`${who}_printed_name`] = one?.name ?? "";
    fields[`${who}_signed_date`] = one?.date ?? "____________________";
  }
  return { fields, images };
}

function renderDocx(kind: FormKind, fields: Record<string, unknown>, images: Record<string, Buffer>) {
  const zip = new PizZip(readFileSync(new URL(FORM_FILES[kind], TEMPLATES)));
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{{", end: "}}" },
  });
  doc.render(fields);
  const out = doc.getZip();
  for (const [marker, png] of Object.entries(images)) placeImage(out, marker, png);
  return out.generate({ type: "nodebuffer", compression: "DEFLATE" }) as Buffer;
}

/** A signature's data URL as PNG bytes (the file store may keep it as WebP; Word takes PNG). */
const pngOf = async (image: string | null) => {
  const found = image && /^data:image\/(png|webp|jpeg);base64,(.+)$/.exec(image);
  if (!found) return null;
  const bytes = Buffer.from(found[2] as string, "base64");
  return found[1] === "png" ? bytes : await sharp(bytes).png().toBuffer();
};

// ── One form ───────────────────────────────────────────────────────────────────────────────────

type Paper = {
  kind: FormKind;
  employee: { name: string; employeeCode: string | null; position: string | null; department: string | null };
  superior: string | null;
  day: string;
  filedOn: string;
  from: string | null;
  to: string | null;
  place: string | null;
  reason: string;
  details: FormDetails | null;
  otType: keyof typeof OT_TYPES | null;
  otMinutes: number | null;
  otNight: number | null;
  employeeSign: Sign;
  supervisorSign: Sign;
  hrSign: Sign;
};

function writePaper(paper: Paper): Buffer {
  const e = paper.employee;
  const day = fmtDay(paper.day);
  if (paper.kind === "ob") {
    const { fields, images } = signatureFields({
      employee: paper.employeeSign,
      supervisor: paper.supervisorSign,
      hr: paper.hrSign,
    });
    // The itinerary as filed; an older form kept one place and its times.
    const filed = paper.details && "stops" in paper.details ? paper.details : null;
    const stops = filed
      ? filed.stops.map((one) => ({
          from: one.from ?? "",
          to: one.to,
          purpose: one.purpose,
          departure: clock(one.departure),
          return: clock(one.return),
        }))
      : [{ from: "", to: paper.place ?? "", purpose: paper.reason, departure: clock(paper.from), return: clock(paper.to) }];
    return renderDocx(
      "ob",
      {
        employee_name: e.name,
        department: e.department ?? "",
        company: COMPANY_NAME,
        position: e.position ?? "",
        date_of_ob: filed?.dayWeight === 0.5 ? `${day} (half day)` : day,
        stops: padRows(stops, 15, { from: "", to: "", purpose: "", departure: "", return: "" }),
        ...fields,
      },
      images,
    );
  }
  if (paper.kind === "wfh" || paper.kind === "eod") {
    // These templates have one approval box: whoever decided signs it (the superior, or HR).
    const { fields, images } = signatureFields({
      employee: paper.employeeSign,
      supervisor: paper.supervisorSign ?? paper.hrSign,
    });
    const activities = ((paper.details as { activities?: EodActivity[] } | null)?.activities ?? []).map((one) => ({
      time_in: clock(one.timeIn),
      time_out: clock(one.timeOut),
      location: one.location ?? "",
      details: one.details,
      deadline: one.deadline ?? "",
      remarks: one.remarks ?? "",
    }));
    return renderDocx(
      paper.kind,
      {
        employee_name: e.name,
        position: e.position ?? "",
        department: e.department ?? "",
        superior: paper.superior ?? "",
        date_of_wfh: day,
        purpose: paper.reason,
        activities: padRows(activities, 26, { time_in: "", time_out: "", location: "", details: "", deadline: "", remarks: "" }),
        ...fields,
      },
      images,
    );
  }
  if (paper.kind === "incident") {
    const incident = paper.details as IncidentDetails | null;
    const { fields, images } = signatureFields({ employee: paper.employeeSign, supervisor: paper.supervisorSign });
    const types: Record<string, string> = {
      "Safety / Accident": "t_safety",
      Misconduct: "t_misconduct",
      "Property Damage": "t_property",
      Security: "t_security",
      Other: "t_other",
    };
    return renderDocx(
      "incident",
      {
        reporting_employee: e.name,
        department: e.department ?? "",
        incident_when: incident ? `${day}, ${clock(incident.time)}` : day,
        location: incident?.location ?? "",
        description: paper.reason,
        persons: incident?.persons ?? "",
        action: incident?.action ?? "",
        other_text: incident?.type === "Other" && incident.otherText ? `: ${incident.otherText}` : "",
        ...Object.fromEntries(Object.entries(types).map(([label, key]) => [key, glyph(label === incident?.type)])),
        ...fields,
      },
      images,
    );
  }
  const { fields, images } = signatureFields({
    employee: paper.employeeSign,
    supervisor: paper.supervisorSign,
    hr: paper.hrSign,
  });
  const minutes = paper.otMinutes ?? 0;
  const night = paper.otNight ?? 0;
  return renderDocx(
    "ot",
    {
      employee_name: e.name,
      employee_id: e.employeeCode ?? "",
      department: e.department ?? "",
      date_filed: paper.filedOn,
      date_ot: day,
      ot_type: paper.otType ? OT_TYPES[paper.otType] : "",
      time_in: clock(paper.from),
      time_out: clock(paper.to),
      total_hours: `${hoursWords(minutes)}${night ? ` (${hoursWords(night)} night differential)` : ""}`,
      reason: paper.reason,
      ...fields,
    },
    images,
  );
}

const fileName = (kind: FormKind, name: string) => `${FORM_LABELS[kind]} - ${name}.docx`;

/** A filed form as the HR Portal's Word form, signed so far (any status), for whoever may read it. */
export async function formDocx(db: Database, me: Me, formId: number): Promise<{ name: string; bytes: Buffer }> {
  const { row, signers } = await formPaper(db, me, formId);
  const box = async (name: string): Promise<Sign> => {
    const one = signers.find((s) => s.box === name);
    return one?.at && one.name ? { name: one.name, date: fmtMoment(one.at), png: await pngOf(one.image) } : null;
  };
  const bytes = writePaper({
    kind: row.kind,
    employee: row,
    superior: row.approver,
    day: row.day,
    filedOn: fmtMoment(row.madeAt),
    from: row.from,
    to: row.to,
    place: row.place,
    reason: row.reason,
    details: row.details,
    otType: row.otType,
    otMinutes: row.otMinutes,
    otNight: row.otNight,
    employeeSign: (await box("Employee")) ?? (await box("Reported by")),
    supervisorSign: await box("Immediate superior"),
    hrSign: await box("Human Resources"),
  });
  return { name: fileName(row.kind, row.name), bytes };
}

/** The form as it would be sent, with the filer's e-signature: checked like a real filing, nothing saved. */
export async function previewFormDocx(db: Database, me: Me, input: FormInput): Promise<{ name: string; bytes: Buffer }> {
  const form = await readForm(db, me, input);
  const [person] = await rows<{ name: string; employeeCode: string | null; position: string | null; department: string | null }>(
    db,
    sql`select p.name, e.employee_code as "employeeCode", e.position, ${departmentOf} as department
      from person p left join employee e on e.person_id = p.id where p.id = ${form.personId}`,
  );
  const now = new Date().toISOString();
  const today = fmtMoment(now);
  const mine: Sign = { name: me.name, date: today, png: await pngOf(await signatureAt(db, me.id, now)) };
  // Head Requisition: the head signs the employee's and the superior's boxes.
  const head = form.headBy !== null;
  const bytes = writePaper({
    kind: form.kind,
    employee: person ?? { name: form.personName, employeeCode: null, position: null, department: null },
    superior: head ? me.name : form.approverName,
    day: form.day,
    filedOn: today,
    from: form.fromTime,
    to: form.toTime,
    place: form.place,
    reason: form.reason,
    details: form.details,
    otType: form.otType,
    otMinutes: form.otMinutes,
    otNight: form.otNight,
    employeeSign: mine,
    supervisorSign: head ? mine : null,
    hrSign: null,
  });
  return { name: fileName(form.kind, form.personName), bytes };
}
