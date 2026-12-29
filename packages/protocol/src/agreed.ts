// 说好的 / What we agreed: the one page a piece of work with a list is held to (design/work-engine.md §5a).
// It is no store of its own. A line is a stretch of the person's own words, cut out of their message by code
// (D1220's `said_read`), so where it was said is part of what it is; an edit on the page is a message of
// theirs like any other, with the line it takes the place of quoted above it. What Ducter suggests is a
// `agreed` event until the person says yes; their yes is the message that puts it there.

/** Past this many lines Ducter suggests what to put together, and adds nothing of its own. */
export const AGREED_MOST = 40;
/** One line typed on the page, or suggested, at most. */
export const AGREED_LINE_MAX = 600;

export interface AgreedWas {
  text: string;
  at: string;
  seq: number;
}
export interface AgreedLine {
  /** The message it is cut from, and which piece of it. */
  id: string;
  text: string;
  /** Where in the work's Log it was said, and when. */
  seq: number;
  at: string;
  /** Typed on the page itself. */
  edited?: true;
  /** Ducter's words, and the person said yes to them. */
  yes?: true;
  /** What stood there before, the newest first. */
  was?: AgreedWas[];
  /** It stands beside another that may be the one meant, and the person says which: lines with the same `both` are one question. */
  both?: string;
  /** Not two devices at once: the later line may take the earlier one's place, and a reading couldn't tell. On each of them; they may keep both. */
  unsure?: true;
  /** The thing of the list it was said about, when it was said on that thing's page. */
  about?: string;
}
export interface AgreedAsk {
  id: string;
  text: string;
  at: string;
  /** The lines it would take the place of, as they read now. */
  over?: string[];
}
/** The page as a client draws it. */
export interface AgreedPage {
  lines: AgreedLine[];
  /** What Ducter suggests and nobody has answered: not on the page. */
  asks?: AgreedAsk[];
  /** Of the AIs at work on it now, how many have read it as it stands. */
  readers?: { at: number; read: number };
  /** Messages of theirs not looked through yet: what holds of them comes. */
  unread?: number;
  /** It changed since the work began, so who has read it is worth saying. */
  changed?: true;
}

/** Ducter's suggestion, or the person's no to it. A yes is their own message (`AgreedMark.yes`). */
export interface AgreedEvent {
  taskId: string;
  id: string;
  text?: string;
  /** Line ids. */
  over?: string[];
  no?: true;
}
/** On the person's message (`task_event.raw.agreed`) when it came from the page. */
export interface AgreedMark {
  /** The line it took the place of, as it read. */
  was?: string;
  /** Taken off. */
  off?: true;
  /** The suggestion they said yes to. */
  yes?: string;
}
