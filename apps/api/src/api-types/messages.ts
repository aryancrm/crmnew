// What the API sends and takes: messages. All of them are re-exported by ../types.ts.
// ---- Messages between the people of the company ----

export type MessageKind = "direct" | "group" | "announcement";

export type MessageThreadRow = {
  id: number;
  kind: MessageKind;
  /** The other person for a direct thread; the team or the title otherwise. */
  title: string;
  /** Who it went to, in words: "NCR 1 (4 people)", "Everyone", "Ryan". */
  to: string;
  members: number;
  last: { by: string; body: string; at: string } | null;
  unread: number;
  /** An announcement this person hasn't read. */
  createdBy: string;
  /** The other person, on a one-to-one chat (29 Nov: "/messages?to=<person>" opens their chat). */
  withId?: number | null;
};

export type MessageThreads = { threads: MessageThreadRow[]; unread: number };

export type MessageThread = MessageThreadRow & {
  messages: { id: number; byId: number; by: string; body: string; at: string; mine: boolean }[];
  /** Who is on it and whether they have read the latest (an announcement's "seen by"). */
  people: { id: number; name: string; title: string | null; read: boolean }[];
  can: { reply: boolean };
};

/** Whom this person can write to. */
export type MessageAddressBook = {
  people: {
    id: number;
    name: string;
    title: string | null;
    login: string | null;
    team: string | null;
  }[];
  /** Teams they may write to (a lead their own and those under; the CEO and the Admin any). */
  units: { id: number; name: string; people: number }[];
  can: { everyone: boolean; announce: boolean };
};

export type MessageInput = {
  to:
    | { kind: "person"; personId: number }
    | { kind: "people"; personIds: number[] }
    | { kind: "unit"; unitId: number }
    | { kind: "everyone" };
  /** One way: they read it, they don't reply. */
  announcement?: boolean;
  title?: string | null;
  body: string;
};
