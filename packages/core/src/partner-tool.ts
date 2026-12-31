// D486: the partner's own word on the person's partners. One tool, four verbs:
//
// - make: the person asked for another partner ("再给我做一个管家里事的伙伴"): made at once, with a
//   name and what it looks after in their words. It shows in the list of partners (D513); a tap talks to it.
// - pass: the person's words meant for another partner (they named it, or asked to tell it) go into
//   that partner's own conversation as theirs, marked passed on by this one. It answers there; the
//   person sees the dot on its stone. Nothing else of this conversation goes along (D24, D309).
// - switch: D649, in a chat app: asking for someone is switching. The chat-app thread is with
//   that partner from now on (no quiet fall-back), and that partner answers there first under its
//   name. Code guards only that the turn came from a chat app and that the partner is real; the
//   model judges what the person asked (principle 21).
// - set: a new name, or what it looks after, in the person's words. D750 (issue #340): or the
//   language it replies in, when the person asks for one in the chat ("keep this conversation in
//   Brazilian Portuguese", "用中文回我"): the same 回你用的语言 / Replies in Settings shows, which
//   wins over detection. The model judges the words; code checks only that it is a language tag.
//
// The model judges whose a request is (principle 21); code guards the invariants only: the four
// at most, a unique name, never passing to itself, never removing (Settings does that, two taps).
import type { Bodies, ChannelKind, ChatThread, LogEvent } from "@ducter/protocol";
import { CHANNEL_KINDS } from "@ducter/protocol";
import type { LogStore, SettingsApi } from "@ducter/protocol/src/internal.ts";
import { langName, normalizeTag, type SettingsPatch } from "@ducter/protocol";
import { DEFAULT_PARTNER, PARTNERS_MAX, PARTNER_ABOUT_MAX, PARTNER_NAME_MAX, channelOf } from "@ducter/protocol/src/partners.ts";
import { TURN_MS } from "./channels/hub.ts";
import type { CoreMcpHub } from "./mcp.ts";
import type { Partners } from "./partners.ts";
import type { PartnerDrafts } from "./partner-draft.ts";

/** How long passed words may be (the person's words, not a summary of this conversation). */
export const PASS_MAX = 2_000;

/**
 * D1266: the message this turn answers, by the turn's own record. Of several, the one that holds the passed
 * words, else the newest when they were all said in one place; none: nobody can say, and nothing is guessed.
 */
function answering(log: LogStore, me: string, seqs: readonly number[], words = ""): LogEvent<"user_msg"> | undefined {
  const flat = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
  const msgs = seqs.flatMap((s) => log.read({ stream: channelOf(me), fromSeq: s, limit: 1 }).filter((e) => e.seq === s && e.kind === "user_msg" && e.origin === "user")) as LogEvent<"user_msg">[];
  const holds = words.trim() ? msgs.findLast((e) => flat(e.body.text).includes(flat(words))) : undefined;
  const spots = new Set(msgs.map((e) => JSON.stringify([e.body.passed?.via ?? e.body.via, e.body.thread ?? null])));
  return holds ?? (spots.size === 1 ? msgs.at(-1) : undefined);
}
/** D649: the chat-app turn that message belongs to, while it is now; with the thread it was
 *  written in (D580), so the partner it is passed or switched to reads it too. */
function chatTurn(e: LogEvent<"user_msg"> | undefined, now: () => number): { kind: ChannelKind; text: string; seq: number; thread?: ChatThread } | undefined {
  if (!e) return undefined;
  const b = e.body as Bodies["user_msg"];
  // Words another partner passed on belong to a chat-app turn only when they carry it (passed.via):
  // the partner they went to answers in that chat app, so it may hand the turn on in turn.
  const via = b.passed ? b.passed.via : b.via;
  if (!via || !(CHANNEL_KINDS as readonly string[]).includes(via)) return undefined;
  const at = Date.parse(e.ts);
  if (Number.isFinite(at) && now() - at > TURN_MS) return undefined;
  return { kind: via as ChannelKind, text: b.text, seq: e.seq, ...(b.thread ? { thread: b.thread } : {}) };
}

export function registerPartnerTool(mcp: CoreMcpHub, deps: { log: LogStore; partners: Partners; now?: () => number; /** The events that woke the turn a partner is in now. */ turn?: (persona: string) => readonly number[]; /** A link that opens the person's chat-app message at this seq (its thread), where the app has one. */ link?: (seq: number) => string | undefined; settings?: SettingsApi & { set(patch: SettingsPatch): string[] }; /** D808: do=design opens the one task that draws a partner. */ drafts?: Pick<PartnerDrafts, "start"> }) {
  const { partners, log } = deps;
  const now = deps.now ?? Date.now;
  const description =
    "The user's partners (the [partners] line lists the others and what each looks after). " +
    `do=make: the user asks for another partner ("再给我做一个管家里事的伙伴"): name (theirs, or a short warm one you pick when they gave none) and about (what it looks after, their words); at most ${PARTNERS_MAX} partners. ` +
    "do=design: they want the new partner to look like something of their own (\"样子是一只泥塑猫头鹰\", \"a little clay robot\"): looks (their words for how it looks), about, and name only if they gave one. Ducter opens one task that draws it and writes it up; they see it on one card and add it with their own tap, so never do=make for it. Then one short line that it's being drawn. " +
    "do=design with to: they want a partner they already have to look different (\"把企鹅换成海盗船长造型\", \"give yourself a new look\"): to = that partner's name, looks = the new look in their words, and no name or about (only its figure changes; its name, words, memory and conversations stay). Say in one short line that its new look is being drawn. " +
    "do=pass: the user's words are for another partner's own conversation (they name it, or ask you to tell it), and are not a switch: to = its name, text = what they want, in their words. It lands in that partner's own conversation and it answers there; nothing else of yours goes along. When a request only falls in another partner's care, offer to pass it in one short line instead. " +
    "do=switch: in a chat app, the user asks to talk to another partner there, to bring one in, or to come back to one (they name it, ask to switch, ask whether they can talk to it, or the name stands alone): the chat-app thread is with that partner from then on, and it answers there first, under its name. Use it whenever the person wants that partner here; use pass for words meant for the partner's own conversation. " +
    "do=set: rename one (to, name) or change what it looks after (to, about), on the user's word. do=set language: whenever the user asks you to reply in or keep to a language (\"keep this in Brazilian Portuguese\", \"以后都用中文回我\"), set it here, not as a memory: its tag (pt-BR, zh, en), or auto to follow them again; Settings shows it as Replies in. After any of these say one short line at most; never claim the other partner's answer.";
  mcp.register(
    "partner",
    "partner",
    description,
    {
      type: "object",
      properties: {
        do: { type: "string", enum: ["make", "design", "pass", "switch", "set"] },
        to: { type: "string", description: "pass, switch, set: the partner's name; design: the partner whose look is redrawn" },
        name: { type: "string", description: `make, set: its name (at most ${PARTNER_NAME_MAX} characters)` },
        about: { type: "string", description: `make, design, set: what it looks after, the user's words (at most ${PARTNER_ABOUT_MAX})` },
        looks: { type: "string", description: "design: how it looks, the user's words" },
        text: { type: "string", description: "pass: the user's words for it" },
        language: { type: "string", description: "set: the language you reply in from now on, a tag or auto" },
      },
      required: ["do"],
    },
    async (args, ctx) => {
      const a = (args ?? {}) as { do?: string; to?: string; name?: string; about?: string; looks?: string; text?: string; language?: string };
      const me = ctx.persona && partners.has(ctx.persona) ? ctx.persona : DEFAULT_PARTNER;
      const names = () => partners.list().map((p) => p.name).join(", ");
      // D750 (issue #340): a language said in the chat wins over detection (Replies in).
      if (a.do === "set" && a.language !== undefined && a.name === undefined && a.about === undefined) {
        if (!deps.settings) return { ok: false, error: "Replies in can't be set from here." };
        const raw = String(a.language).trim();
        const tag = raw.toLowerCase() === "auto" ? "auto" : normalizeTag(raw);
        if (!tag) return { ok: false, error: `"${raw}" is not a language tag: use one like pt-BR, zh or en, or auto.` };
        deps.settings.set({ language: tag });
        return { ok: true, language: tag, next: `Saved: Settings shows it as Replies in. Say it back in one short line${tag === "auto" ? ", in the language they wrote in" : ` in ${langName(tag)}`}, nothing more.` };
      }
      if (!partners.on()) return { ok: false, error: "This home has one partner only." };
      if (a.do === "design") {
        if (!deps.drafts) return { ok: false, error: "A partner can't be drawn on this home." };
        const r = await deps.drafts.start(me, { looks: String(a.looks ?? ""), ...(a.to ? { to: String(a.to) } : {}), ...(a.name ? { name: String(a.name) } : {}), ...(a.about ? { about: String(a.about) } : {}) });
        if (!r.ok) return { ok: false, error: `Not started: ${r.error}.` };
        return { ok: true, drawing: { taskId: r.taskId }, next: `One task is drawing it now and writing it up; when it's done the user gets one card with it${a.to ? " to put on that partner" : " to add"} with their own tap. Say that in one short line; nothing is ${a.to ? "changed" : "added"} yet.` };
      }
      if (a.do === "make") {
        const r = partners.add({ name: String(a.name ?? ""), ...(a.about !== undefined ? { about: a.about } : {}) });
        if (!r.ok) {
          const why = { empty: "it needs a name", long: `a name is at most ${PARTNER_NAME_MAX} characters`, taken: `the name is taken (partners now: ${names()})`, full: `the user already has ${PARTNERS_MAX} partners, the most a home has`, unknown: "it couldn't be made" }[r.error];
          return { ok: false, error: `Not made: ${why}.` };
        }
        return { ok: true, made: { name: r.partner.name, ...(r.partner.about ? { about: r.partner.about } : {}) }, next: `${r.partner.name} is made. It is in the user's list of partners now (on a computer, left of this conversation; on a phone, one tap back with ‹); a tap on it talks to it, and it keeps its own conversation and memory. Tell them that in one short line. Pass nothing to it unless they ask.` };
      }
      const target = partners.byName(String(a.to ?? ""));
      if (!target) return { ok: false, error: `No partner called "${String(a.to ?? "")}". The user's partners: ${names()}.` };
      if (a.do === "set") {
        if (target.id === DEFAULT_PARTNER && a.name !== undefined) return { ok: false, error: "This partner is renamed in Settings › Partner (its name is the one Mem knows)." };
        const r = partners.set(target.id, { ...(a.name !== undefined ? { name: a.name } : {}), ...(a.about !== undefined ? { about: a.about } : {}) });
        if (!r.ok) return { ok: false, error: r.error === "taken" ? `That name is taken (partners now: ${names()}).` : `Not changed (${r.error}).` };
        return { ok: true, now: { name: r.partner.name, ...(r.partner.about ? { about: r.partner.about } : {}) } };
      }
      if (a.do === "switch") {
        if (partners.list().length < 2) return { ok: false, error: "This home has one partner only; there is nobody to switch to." };
        const turn = chatTurn(answering(log, me, deps.turn?.(me) ?? []), now);
        if (!turn) return { ok: false, error: "Not in a chat app just now: in the user's Ducter apps they switch with a tap on a partner; for words meant for one there, use do=pass." };
        if (target.id === me) return { ok: true, with: target.name, next: `The chat is already with you here: answer the user's words now, in one short line.` };
        // D649: the person's own words go along, so the partner they asked for knows what was said;
        // and the thread they were written in (D580, already bounded when read), so it answers what
        // they are about there.
        const link = deps.link?.(turn.seq);
        log.append({ stream: channelOf(target.id), origin: "user", kind: "user_msg", persona: target.id, body: { text: [...turn.text].slice(0, PASS_MAX).join(""), ...(turn.thread ? { thread: turn.thread } : {}), passed: { from: me, via: turn.kind, seq: turn.seq, ...(link ? { link } : {}) } } });
        // The person sees, under their words here, who has them now.
        log.append({ stream: channelOf(me), origin: "system", kind: "passed_on", persona: me, body: { aboutSeq: turn.seq, to: target.id, how: "switch" } });
        return { ok: true, with: target.name, next: `The chat is with ${target.name} now; ${target.name} has the user's words and the thread, and answers there first under its name. Ducter shows the user that ${target.name} has it (a line under their words here; in the chat app, ${target.name}'s answer). Say nothing more, unless they also asked you something: then answer only that, in one short line; never answer for ${target.name}.` };
      }
      if (a.do === "pass") {
        if (target.id === me) return { ok: false, error: "That is you: answer it here." };
        const text = String(a.text ?? "").trim();
        if (!text) return { ok: false, error: "Nothing to pass: text is the user's words for it." };
        // During a chat-app turn the words carry that turn (its app, which message, the thread it was
        // written in): the partner answers there, so it reads what the person is about there.
        const from = answering(log, me, deps.turn?.(me) ?? [], text);
        const turn = chatTurn(from, now);
        const link = turn ? deps.link?.(turn.seq) : undefined;
        log.append({ stream: channelOf(target.id), origin: "user", kind: "user_msg", persona: target.id, body: { text: [...text].slice(0, PASS_MAX).join(""), ...(turn?.thread ? { thread: turn.thread } : {}), passed: { from: me, ...(turn ? { via: turn.kind, seq: turn.seq } : {}), ...(link ? { link } : {}) } } });
        // Under the words themselves here, who has them now (in a chat app or in the app).
        const said = from?.seq;
        if (said !== undefined) log.append({ stream: channelOf(me), origin: "system", kind: "passed_on", persona: me, body: { aboutSeq: said, to: target.id, how: "pass" } });
        return { ok: true, passed: target.name, next: `It is in ${target.name}'s own conversation; ${target.name} answers there, and in the chat app when they wrote from one. The user sees under their words that ${target.name} has it. Say so in one short line, nothing more; you won't see its answer.` };
      }
      return { ok: false, error: "do is make, pass, switch or set." };
    },
  );
}
