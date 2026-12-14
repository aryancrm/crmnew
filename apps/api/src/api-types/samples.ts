// What the API sends and takes: samples. All of them are re-exported by ../types.ts.
// ---------------------------------------------------------------- samples and gifts (ERP phase 3)

export type SampleKind = "samples" | "gifts";
export type SampleLineInput = { medicineId: number; qty: number };
export type SampleRequestStatus = "submitted" | "approved" | "rejected" | "withdrawn" | "issued" | "received";
export type SamplesOfPerson = {
  personId: number;
  person: string;
  month: string;
  own: boolean;
  held: { kind: SampleKind; batchId: number; batchNo: string; medicineId: number; medicine: string; expires: string | null; qty: number; tone: "ok" | "soon" | "expired" }[];
  requests: { id: number; code: string; kind: SampleKind; status: SampleRequestStatus; note: string | null; rejectReason: string | null; askedAt: string; lines: { medicine: string; qty: number }[] }[];
  month_: { givenSamples: number; givenGifts: number; doctors: number; receivedSamples: number; receivedGifts: number; countedSamples: boolean; countedGifts: boolean };
  can: { ask: boolean };
};
export type TeamSamples = {
  month: string;
  reps: { personId: number; name: string; samples: number; gifts: number; received: number; given: number; doctors: number; counted: boolean; difference: number }[];
  requests: { id: number; code: string; kind: SampleKind; status: SampleRequestStatus; note: string | null; personId: number; person: string; askedAt: string; lines: { medicine: string; qty: number }[]; canDecide: boolean; canIssue: boolean }[];
  counts: { personId: number; person: string; kind: SampleKind; medicine: string; difference: number; reason: string | null; at: string }[];
  doctors: { customerId: number; doctor: string; personId: number; person: string; medicines: string; pieces: number; visits: number }[];
  can: { send: boolean };
  /** For the stock desk and Dispatch (who send with no request): the field people to send to and
   *  the warehouses to send out of, the default one first. Empty for everyone else. */
  sendTo: { id: number; name: string }[];
  warehouses: { id: number; name: string }[];
};
/** Every file about a customer (ERP phase 4): where it came from, what it is, where it opens. */
export type CustomerFiles = {
  files: { source: "customer" | "order" | "case" | "sample"; kind: string; name: string; mime: string; at: string; by: string; record: string | null; link: string | null; url: string }[];
};
