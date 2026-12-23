// What the API sends and takes: conversations. All of them are re-exported by ../types.ts.
// ---------------------------------------------------------------- conversations

export type ChatChannel = "messenger" | "email";
export type ChannelKind = ChatChannel | "website";
export type CaseType = "enquiry" | "website_order";

/** A website order as the customer placed it, on its case. Money in centavos. */
/** Where a delivery option delivers, as the website names it. */
export type DeliveryArea = "metro_manila" | "outside_metro_manila";

/** One of the delivery options the website's checkout offers (Channels → Delivery options). Money
 *  in whole centavos. */
export type DeliveryOption = {
  id: number;
  /** The website knows it by this; never changes. */
  code: string;
  name: string;
  description: string | null;
  fee: number;
  /** Free when the medicines come to this much or more; null: never free. */
  freeAbove: number | null;
  areas: DeliveryArea[];
  active: boolean;
  sort: number;
};

/** Channels → Delivery options: the list and what each website last took. */
export type DeliveryOptionsPage = {
  options: DeliveryOption[];
  websites: { id: number; name: string; linked: boolean; sentAt: string | null; error: string | null }[];
};

export type WebOrderView = {
  id: number;
  site: string;
  ref: string;
  /** The website's status, and in words. */
  status: string;
  statusLabel: string;
  placedAt: string | null;
  adminUrl: string | null;
  paymentMethod: string | null;
  benefit: string | null;
  assistance: string | null;
  items: {
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    matched: boolean;
  }[];
  /** Points the customer used at the website's checkout (1 point = ₱1). */
  pointsRedeemed: number;
  money: {
    subtotal: number;
    vatExempted: number;
    discount: number;
    deliveryFee: number;
    total: number;
  };
  files: { name: string | null; kind: string; fetched: boolean; gaveUp: boolean }[];
  /** What the CRM is telling the website, and why it didn't go. */
  push: { status: string | null; error: string | null; pushedAt: string | null };
  /** The delivery option and area the customer chose at the website's checkout (19 Dec 2026);
   *  null for an order placed while the CRM sent no options. */
  delivery: { option: string | null; name: string | null; area: DeliveryArea | null } | null;
};

/** A website's connection, under Channels. */
export type WebsiteStatus = {
  lastCall: { at: string; event: string; outcome: string; error: string | null } | null;
  orders: number;
  /** Orders that have no case (came late, or cancelled before one opened). */
  noCase: {
    id: number;
    ref: string;
    status: string;
    placedAt: string | null;
    note: string | null;
  }[];
  /** Statuses the website refused or didn't take. */
  pushFailing: { id: number; ref: string; status: string; error: string }[];
  refusals: { at: string; event: string; ref: string | null; error: string }[];
  /** The stock link (the old CRM's catalogue push): where it goes, when it last sent, what went
   *  wrong. Off while there is no address. */
  catalog: { url: string | null; sentAt: string | null; sent: number | null; checkedAt: string | null; error: string | null };
};

export type ChatSummary = {
  leadId: number;
  code: string;
  name: string;
  patient: string | null;
  channel: ChatChannel;
  account: string;
  lastMessage: string | null;
  lastMessageAt: string | null;
  awaitingReply: boolean;
  unread: boolean;
  owner: string | null;
  step: string;
  lost: boolean;
};

export type InboxFilter = "all" | "needs" | "mine";

export type InboxList = {
  filter: InboxFilter;
  chats: ChatSummary[];
  counts: Record<InboxFilter, number>;
  accounts: { id: number; kind: ChatChannel; name: string }[];
  /** Email senders waiting for "Make enquiry". */
  held: number;
  can: { reply: boolean; manageChannels: boolean };
};

export type ChatFile = { fileId?: number; name?: string; mime?: string; missing?: boolean };

export type ChatLine = {
  id: string;
  kind: "message" | "note";
  direction: "in" | "out" | null;
  text: string;
  subject: string | null;
  files: ChatFile[];
  reaction: string | null;
  /** Who on the desk wrote it; null for theirs, or ours from Facebook's own inbox. */
  by: string | null;
  at: string;
};

export type ChatThread = {
  leadId: number;
  channel: ChatChannel;
  account: string;
  /** Their email address; a Messenger conversation shows the page instead. */
  address: string | null;
  lines: ChatLine[];
  /** They read our messages up to here (Messenger). */
  readAt: string | null;
  lastInboundAt: string | null;
  can: { reply: boolean; why: string | null };
};

export type HeldSender = {
  id: number;
  accountId: number;
  mailbox: string;
  address: string;
  name: string | null;
  subject: string;
  snippet: string;
  count: number;
  at: string;
};

export type ChannelStatus = {
  id: number;
  kind: ChannelKind;
  key: string;
  name: string;
  intake: "screen" | "all";
  active: boolean;
  connectedAt: string;
  syncedAt: string | null;
  syncError: string | null;
  /** Webhook events waiting to be worked, and those that kept failing. */
  waiting: number;
  failed: number;
  held: number;
  website: WebsiteStatus | null;
};

export type ChannelsData = {
  channels: ChannelStatus[];
  /** Webhook events for a page nobody connected yet, by page id. */
  unrouted: { page: string; count: number }[];
  webhook: { path: string; websitePath: string; secretSet: boolean; verifyTokenSet: boolean };
  /** A developer's computer: Meta and the mail servers are answered locally. */
  sink: { messenger: boolean; mail: boolean };
  can: { manage: boolean };
};
