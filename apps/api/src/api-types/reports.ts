// What the API sends and takes: reports. All of them are re-exported by ../types.ts.
// ---------------------------------------------------------------- reports

/** A person in a channel, with the people who report to them under them. */
export type ChannelPerson = {
  id: number;
  name: string;
  roleLabel: string;
  title: string | null;
  area: string | null;
  team: ChannelPerson[];
};

/** One sales channel: its named head, its people by who reports to whom, what it looks after. */
export type ChannelReportRow = {
  id: number;
  code: string;
  name: string;
  /** The head named on the channel. Null until the Admin names one. */
  head: { id: number; name: string; title: string | null } | null;
  /** How many people work in the channel. */
  people: number;
  medreps: number;
  /** The channel's people as a tree: those at the top first, their teams under them. */
  tree: ChannelPerson[];
  areas: number;
  customers: number;
};

export type ChannelReport = { channels: ChannelReportRow[] };
