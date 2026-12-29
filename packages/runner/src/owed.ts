// D1155 (design/focus-window-states.md, "Words sent to a task"): the words a task was sent and hasn't got
// yet, as the Log says them. Words are on the Log before anything is tried with them (`owed`); each
// thing that happens to them later is one raw line naming their seq:
//   carried  the session took them (`unread`: into a turn already running, not seen by the agent yet;
//            `opens`: as a turn of their own; `since`: a turn end up to there in its journal is from before;
//            `unsure`: its computer didn't say)
//   read     the agent's own echo of words sent into a turn (`heard` beside it: a rarer key to find it by)
//   settled  the turn they opened showed something (its echo, output, its end), or every turn since is over
//   handedBack  its session ended, or its turn was stopped, before it read them
//   unsent   no session could be opened, so the agent never saw them (until the next one opens, `open`)
//   waits    the person's Stop holds them: they go with the next words, never by themselves
//   goOn     it holds them no longer: the person's or the partner's next words came, or the Stop couldn't be made
//   stands   whether such a Stop stands: then what Ducter says by itself waits with them
//   line     their order, where it isn't the Log's
//   held     on the words' own line: finished work isn't woken for them; they go with its next turn (D1229)
//   wanted, opening  on the words' own line too (see Owed)
//   letGo    they won't be sent: their sender heard the error, or the task is over
// So the queue is never kept anywhere else: it is what the Log says after a restart.
import { causeOf, isTheirs, isTurnCause, type Bodies, type Delivery, type LogEvent, type MediaRef, type TurnCause } from "@ducter/protocol";
import { slashKeepsFirst } from "./slash-first.ts";

export interface Owed {
  /** Where its words are in the Log: its id. */
  seq: number;
  text: string;
  from: NonNullable<Bodies["task_event"]["from"]>;
  /** Why it is said (D1229); absent on words from a Ducter before that. */
  cause?: TurnCause;
  media?: MediaRef[];
  /** "once" (D1192): for one time only. */
  conversation?: boolean | "once";
  /** After the running turn, never into it. */
  queue?: boolean;
  /** Nobody hears a throw for these (or their sender was told they are taken): kept until they arrive. */
  keep: boolean;
  /** The person's answer to the task's question (#363): never given up, whatever refused it. */
  answer?: boolean;
  /** The agent may have them already: it is told so, so nothing is done twice. */
  maybe?: boolean;
  /** A session that ended had them, unread as far as anyone knows. */
  had?: boolean;
  /** Into a running turn: the input id its echo names, and whether that turn has ended since. */
  inputId?: string;
  settled?: boolean;
  /** Turn ends up to this event of its session's stream are from before it was taken: they settle nothing. */
  since?: number;
  /** Its place in the line when that isn't its seq: what the person held is on the Log after words it goes before. */
  at?: number;
  /** What the person held (D325) when these were accepted: said before them. */
  after?: string[];
  /** It opens a turn (else it was sent into one): unread until that turn shows anything. */
  opens?: boolean;
  /** Asked of its session already; asked again after its computer's link or this home came back. */
  asked?: boolean;
  reasked?: boolean;
  /** How often it came back: a new asking has a new id. */
  tries?: number;
  /** The person's Stop holds it (runner holdForStop): said with the next words, never by itself. */
  waits?: boolean;
  /** Said into a running turn with no answer in time: its session's next turn, unless its echo or that answer comes. */
  late?: boolean;
  /** The running turn wouldn't take it: the next one. */
  later?: boolean;
  /** Its computer's Ducter can't say whether the turn that ended had it (before D1155). */
  vague?: boolean;
  /** It opened a turn on a computer that can't say what in its journal came before that (before D1155): a turn's end alone doesn't show the agent had it. */
  unsure?: boolean;
  /** Its refusal by a session at work was said. */
  told?: boolean;
  /** The person asked for this after their Stop, and it came by itself (a wait, a time): it ends the hold as their words do, and is none of theirs. */
  wanted?: boolean;
  /** Ducter answers these words of the person's in the work's talk: whoever is at work only takes them in (core/src/front.ts). */
  front?: true;
  /** The thing of the list these words are about, by name: `text` begins with it as a quoted line. */
  thing?: string;
  /** What a session was to hear first (its brief, the record), held before its turn opened: on the Log as a line of its own. */
  opening?: boolean;
  /** What its sender hears. */
  done?: Delivery;
  err?: unknown;
}

/** What the Log's text is cut to; longer words are kept whole beside it. */
export const SAID_MAX = 16 * 1024;

export const MAYBE_HAD = "(You may have had this message already, just before your session was cut off. If you did, don't act on it a second time.)";

export const inLineOrder = (a: Owed, b: Owed): number => (a.at ?? a.seq) - (b.at ?? b.seq) || a.seq - b.seq;

/** The words of several messages as one turn, in order. */
export const wordsOf = (batch: readonly Owed[]): string => batch.map((o) => (o.maybe && o.text.trim() ? slashKeepsFirst(o.text, MAYBE_HAD) : o.text)).filter((s) => s.trim()).join("\n\n");

/** The person asks for it: their words, whoever carries them, or their answer. Never what a session opens with, whoever asked for that. */
export const theirs = (o: Pick<Owed, "cause" | "from" | "answer" | "conversation" | "opening">): boolean => !o.opening && isTheirs(causeOf(o));

/** The keys of the lines above: what a home that starts looks for (runner RECOVERY_KEYS). */
export const OWED_KEYS = ["owed", "carried", "handedBack", "unsent", "open", "letGo", "settled", "heard", "waits", "goOn", "stands", "line"] as const;

/** What recovery reads of a task's events after a restart; each is one of the Log's MARKED_KEYS (D1178). */
export const RECOVERY_KEYS = ["sessionId", "accountMoved", "compaction_ended", "switched", "folder", ...OWED_KEYS] as const;

/** One task's accepted words from its Log lines (those with an OWED_KEYS key), oldest first. */
export function owedFrom(events: readonly LogEvent[]): { owed: Owed[]; unread: Owed[]; kept: Owed[]; stands: boolean } {
  let stands = false;
  const owed = new Map<number, Owed>();
  const unread = new Map<number, Owed>();
  const kept = new Map<number, Owed>();
  const all = new Map<number, Owed>();
  for (const e of events) {
    if (e.kind !== "task_event") continue;
    const b = e.body as Bodies["task_event"];
    const raw = b.raw as { owed?: unknown; cause?: unknown; held?: unknown; wanted?: unknown; opening?: unknown; whole?: string; delivered?: string; answer?: boolean; carried?: unknown; unread?: unknown; since?: unknown; handedBack?: unknown; unsent?: unknown; open?: unknown; letGo?: unknown; read?: unknown; settled?: unknown; waits?: unknown; goOn?: unknown; stands?: unknown; line?: unknown; opens?: unknown; unsure?: unknown } | undefined;
    if (!raw || typeof raw !== "object") continue;
    if (b.role === "user" && raw.owed === true) {
      const o: Owed = {
        seq: e.seq, text: raw.whole ?? b.text ?? "", from: b.from ?? "user", keep: true, maybe: true,
        ...(b.media?.length ? { media: b.media } : {}), ...(b.conversation ? { conversation: b.once ? ("once" as const) : true } : {}),
        ...(raw.delivered === "queue" ? { queue: true } : {}), ...(raw.answer ? { answer: true } : {}), ...(isTurnCause(raw.cause) ? { cause: raw.cause } : {}),
        ...(raw.wanted === true ? { wanted: true } : {}), ...(raw.opening === true ? { opening: true, maybe: false } : {}), ...((raw as { front?: unknown }).front === true ? { front: true as const } : {}), ...(typeof (raw as { thing?: unknown }).thing === "string" ? { thing: (raw as { thing: string }).thing } : {}),
      };
      all.set(e.seq, o), (raw.held ? kept : owed).set(e.seq, o);
      continue;
    }
    // `carried` is also D1146's note of a record that came along, never a list.
    const seqs = (v: unknown) => (Array.isArray(v) ? (v as number[]) : []);
    // A list is in the line's order.
    const list = [...seqs(raw.carried), ...seqs(raw.handedBack), ...seqs(raw.line)].map((s) => all.get(s)).filter((o) => !!o);
    for (let i = list.length - 2; i >= 0; i--) if (inLineOrder(list[i]!, list[i + 1]!) > 0) list[i]!.at = (list[i + 1]!.at ?? list[i + 1]!.seq) - 0.5;
    for (const s of seqs(raw.carried)) {
      const o = all.get(s);
      owed.delete(s), unread.delete(s), kept.delete(s);
      if (o && typeof raw.unread === "string") (o.inputId = raw.unread), (o.opens = raw.opens === true || undefined), (o.since = typeof raw.since === "number" ? raw.since : undefined), (o.unsure = raw.unsure === true || undefined), unread.set(s, o);
    }
    for (const s of seqs(raw.handedBack)) if (all.has(s)) unread.delete(s), owed.set(s, Object.assign(all.get(s)!, { had: true, opens: undefined }));
    for (const s of seqs(raw.unsent)) if (all.has(s)) all.get(s)!.maybe = false;
    if (raw.open) for (const o of owed.values()) if (!o.opening || !o.waits) o.maybe = true;
    // `settled` is also D633's note of a merged pull request, never a list.
    for (const s of [...seqs(raw.read), ...seqs(raw.settled)]) owed.delete(s), unread.delete(s);
    if (typeof raw.stands === "boolean") {
      // Every word given by then, the ones still at the door too; and ended, every one.
      stands = raw.stands;
      for (const o of [...owed.values(), ...unread.values()]) o.waits = stands || undefined;
    }
    for (const s of seqs(raw.waits)) if (all.has(s)) all.get(s)!.waits = true;
    for (const s of seqs(raw.goOn)) if (all.has(s)) all.get(s)!.waits = undefined;
    for (const s of seqs(raw.letGo)) owed.delete(s), unread.delete(s), kept.delete(s);
  }
  // A home that went between accepting a word and saying what the hold makes of it: what somebody asked ends it, the rest waits.
  if (stands) {
    if ([...owed.values()].some((o) => !o.waits && (o.wanted || theirs(o)))) stands = false;
    for (const o of [...owed.values(), ...unread.values()]) o.waits = stands || undefined;
  }
  const inOrder = (m: Map<number, Owed>) => [...m.values()].sort(inLineOrder);
  return { owed: inOrder(owed), unread: inOrder(unread), kept: inOrder(kept), stands };
}
