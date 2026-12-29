// D808 (#374, D800 (6)): a partner makes a partner (design/personas.md "A partner makes a
// partner").
//
// The person says it in any partner's conversation (「给我做一个管研究的伙伴，样子是一只泥塑猫头鹰」).
// The partner's `partner do=design` opens ONE task here, with a brief written by code: the kit, the
// folder it works in, and the one check it loops on. The task draws the figure with an agent that
// makes pictures (needs.draw) and writes a partner file in a `partner` folder of its own working
// folder; it never writes the home's figures folder or partners.json.
//
//   - partner_draft_check (a task tool, only for these tasks): reads the folder where the task works
//     (the runner's fileOpen, D356's rules: a worker's files come over its link), copies it into
//     <dataDir>/partner-drafts/<taskId>/v<n>/ and runs the kit's own checks on it (the same as
//     `ducter partner figures check` and `ducter partner check`), saying what to fix.
//   - Its done report: the same read and checks once more, then one card in the partner's
//     conversation, **{name} 做好了，要加进来吗？ / {name} is ready. Add it?**, carrying the draft
//     (`partnerDraft`): the figure as the home checked it, served under a `draft-` slug while it is
//     a draft, its name, what it looks after and how it talks. A draft that doesn't check out goes
//     back to the task with what to fix, never to the person. A later draft of the same task closes
//     the earlier card: a changed draft asks again.
//   - **加进来 / Add it** is the person's own Go (no default, never on its own; at PARTNERS_MAX the
//     clients offer no Add and core refuses one): the figure goes into <dataDir>/figures/<slug>/
//     (CustomFigures.install, the CLI's `figures add`) and the file is imported (importBlueprint, the
//     CLI's `import`), both idempotent; clients then walk the new partner into its own conversation
//     (D565). **先不要 / Not now** keeps the draft with the task.
//
// The model judges whether the person asked for a partner with a look of its own (principle 21);
// code guards the invariants: the cap, a free name, the folder the task may write, and that only the
// person's tap adds a partner.
//
// D860: the same task also redraws a partner the person already has (「重新设计一下你的造型」,
// 「给小鸮换个海盗船船长的样子」). `partner do=design to=<its name>` records the partner it dresses;
// the brief says it is a redraw and the card says **{name} 换上了 / {name} is wearing it**, and Add it
// installs the figure and points that partner at it (partners.set, its own figure) and nothing else:
// its name, what it looks after, how it talks, its memory and its conversations stay.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fill, words, type Bodies, type LangTag, type LogEvent, type MediaRef } from "@ducter/protocol";
import type { LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import { DEFAULT_PARTNER, DRAFT_FIGURE_PREFIX, PARTNERS_MAX, PARTNER_ABOUT_MAX, PARTNER_NAME_MAX, PARTNER_POSES, PARTNER_STYLE_MAX, PARTNER_INSTRUCTIONS_MAX, PARTNER_STARTERS_MAX, PARTNER_STARTER_TEXT_MAX, PARTNER_LOOKS, channelOf, type CustomFigureInfo, type PartnerDraftAsk } from "@ducter/protocol/src/partners.ts";
import { CLAY_STYLE_SPEC, CUSTOM_FIGURE_MAX_BYTES, CUSTOM_FIGURE_MAX_PX, CUSTOM_FIGURE_MIN_PX, FIGURE_FILE, FIGURE_MIN_FILL, importBlueprint, validateCustomFigureDir, validatePartnerBlueprint, type CustomFigures, type PartnerBlueprint } from "./partner-kit.ts";
import type { Partners } from "./partners.ts";

export const DRAFTS_DIR = "partner-drafts";
/** How many times a done report whose draft doesn't check out goes back to its task before Ducter stops sending it back. */
export const DRAFT_SEND_BACKS = 3;
/** The folder the task works in, inside its own working folder. */
export const DRAFT_FOLDER = "partner";

/** The words the card and the task's title say (the card is the partner's own ask). */
export const DRAFT_WORDS = {
  zh: {
    question: "{name} 做好了，要加进来吗？",
    go: "加进来",
    hold: "先不要",
    title: "画一个伙伴：{what}",
    redrawQuestion: "{name} 的新样子画好了，要换上吗？",
    redrawGo: "换上",
    redrawTitle: "重新画{name}的样子",
  },
  en: {
    question: "{name} is ready. Add it?",
    go: "Add it",
    hold: "Not now",
    title: "Draw a partner: {what}",
    redrawQuestion: "{name}'s new look is ready. Wear it?",
    redrawGo: "Wear it",
    redrawTitle: "Redraw {name}'s look",
  },
};

interface Rec {
  persona: string;
  at: string;
  /** What the person asked for, in their words. */
  name?: string;
  about?: string;
  looks: string;
  /** D860: the partner this redraws (only its figure changes); absent: a new partner. */
  target?: { id: string; name: string };
  /** The `partner` folder as the task last named it (where it works). */
  folder?: string;
  /** The draft's version: its frames' folder and its slug change with each one. */
  n: number;
  /** The open card's id, while one is open. */
  decisionId?: string;
  sentBack?: number;
  /** After the person's Add it: the figure folder's slug and the partner made. */
  installed?: string;
  added?: string;
}

interface Saved {
  tasks: Record<string, Rec>;
}

/** What the runner gives this module: open a task, tell it something, read a file where it works. */
export interface DraftRunner {
  openTask(input: { persona: string; title: string; brief: string; language?: LangTag; needs?: { draw?: boolean } }): Promise<{ taskId: string }>;
  send: Runner["send"];
  fileOpen?(path: string, taskId?: string): Promise<MediaRef>;
}

export interface PartnerDraftsDeps {
  dataDir: string;
  log: LogStore;
  partners: Partners;
  figures: CustomFigures;
  runner: () => DraftRunner | undefined;
  /** Where a file the runner read is kept on the home (the media store's path for its id). */
  mediaPath: (id: string) => string | undefined;
  decisions: () => { get(id: string): Bodies["decision"] | undefined; isPending(id: string): boolean; close(id: string): boolean } | undefined;
  lang: () => LangTag;
  now?: () => number;
}

export type DraftChecked = { ok: true; blueprint: PartnerBlueprint; figure: CustomFigureInfo; dir: string; notes: string[] } | { ok: false; issues: string[] };

export interface PartnerDrafts {
  /** `partner do=design`: opens the one task that draws it, or (to) redraws an existing partner's look. */
  start(persona: string, a: { name?: string; about?: string; looks: string; to?: string }): Promise<{ ok: true; taskId: string } | { ok: false; error: string }>;
  /** Whether a task is drawing a partner (it gets partner_draft_check). */
  isDraftTask(taskId: string | undefined): boolean;
  /** partner_draft_check: the task's folder read where it works, copied home and checked. */
  check(taskId: string, folder: string): Promise<DraftChecked>;
  /** The frames of an open draft, under its `draft-` slug (GET app/art/custom-fig/<slug>/<pose>.<ext>). */
  resolveAsset(slug: string, pose: string): { path: string; type: string } | undefined;
  /** Add it, by code (the decision_resolved Go does it; tests call it). */
  add(decisionId: string): { ok: true; partnerId: string } | { ok: false; error: string };
  stop(): void;
}

const lower = (s: string) => s.toLowerCase();
const draftSlug = (taskId: string, n: number) => `${DRAFT_FIGURE_PREFIX}${createHash("sha256").update(`${taskId}:${n}`).digest("hex").slice(0, 16)}`;

/** A figure folder's slug from its name: ascii words joined by hyphens, else a short hash. */
export function figureSlugFor(name: string, taken: (slug: string) => boolean): string {
  const base0 = lower(name)
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const ok = /^[a-z][a-z0-9-]{1,23}$/.test(base0) && !base0.startsWith(DRAFT_FIGURE_PREFIX);
  const base = ok ? base0 : `fig-${createHash("sha256").update(name).digest("hex").slice(0, 8)}`;
  if (!taken(base)) return base;
  for (let i = 2; i < 100; i++) if (!taken(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${Date.now().toString(36)}`;
}

/** The brief the drawing task gets (English for the agent; the person's words quoted as theirs). */
export function draftBrief(o: { asker: string; name?: string; about?: string; looks: string; lang: LangTag; redraw?: string }): string {
  const poses = PARTNER_POSES.map((p) => `  - \`${p}\`: ${CLAY_STYLE_SPEC.poses[p]}`).join("\n");
  const said = o.redraw
    ? `the look they want for it: "${o.looks}"`
    : [o.name ? `its name: "${o.name}"` : "", o.about ? `what it looks after: "${o.about}"` : "", `how it looks: "${o.looks}"`].filter(Boolean).join("; ");
  const intro = o.redraw
    ? `The user asked ${o.asker}, their partner in Ducter, to give their partner ${o.redraw} a new look. In their words, ${said}. Only the figure changes: ${o.redraw} keeps its name, what it looks after, how it talks and how it works.`
    : `The user asked ${o.asker}, their partner in Ducter, to make them another partner. In their words, ${said}.`;
  const partnerFile = o.redraw
    ? `- partner.json: only \`name\`, exactly "${o.redraw}". Leave \`about\`, \`look\` and \`profile\` out: a redraw changes the figure alone, and this partner keeps its own words and ways.`
    : `- partner.json: \`name\` (required, at most ${PARTNER_NAME_MAX} characters; theirs when they gave one, else a short warm one in their language that no partner of theirs has), \`about\` (what it looks after, one line, at most ${PARTNER_ABOUT_MAX}), \`look\` (optional, one of ${PARTNER_LOOKS.join(", ")}), \`profile.style\` (how it talks, one line, at most ${PARTNER_STYLE_MAX}), \`profile.instructions\` (how it works, at most ${PARTNER_INSTRUCTIONS_MAX}), \`profile.starters\` (at most ${PARTNER_STARTERS_MAX} lines its empty conversation offers, each \`{ "zh": "…", "en": "…" }\`, at most ${PARTNER_STARTER_TEXT_MAX} characters). Leave \`figure\` out: Ducter sets it to the figure you drew. Write the words in the user's language (${o.lang}).`;
  return [
    intro,
    "Draw it and write its partner file. You never add it yourself: Ducter puts your draft in front of the user on one card, and only their own tap adds it.",
    "",
    "## Where you work",
    `- Only in a folder named \`${DRAFT_FOLDER}\` in your working folder: \`${DRAFT_FOLDER}/partner.json\` and \`${DRAFT_FOLDER}/figure/\` (\`${FIGURE_FILE}\`, \`idle.png\` and the poses).`,
    "- Never write Ducter's figures folder, partners.json or anything else in Ducter's data folder, and never run `ducter partner import`, `create` or `figures add`: the user's Add it does that.",
    "",
    "## The partner kit (what `ducter partner kit` says)",
    partnerFile,
    `- figure/${FIGURE_FILE}: \`name\` (the figure's short name), \`air\` (how it carries itself, a few words), and \`"tint": "none"\` when you paint it in its own colours (else the partner's colour tints it).`,
    `- Material and light: ${CLAY_STYLE_SPEC.material}`,
    `- Composition: ${CLAY_STYLE_SPEC.composition}`,
    `- Colour: ${CLAY_STYLE_SPEC.baseClayColor}`,
    `- Never: ${CLAY_STYLE_SPEC.forbidden.join(", ")}.`,
    `- Frames: PNG with a real alpha channel, square, ${CUSTOM_FIGURE_MIN_PX}..${CUSTOM_FIGURE_MAX_PX} px a side (1024 is good), the same size for every pose, at most ${Math.round(CUSTOM_FIGURE_MAX_BYTES / 1024)} KB each, the figure filling at least ${Math.round(FIGURE_MIN_FILL * 100)}% of the frame. One still image each.`,
    "- The six poses, one character in all of them (the same face, body, size and materials):",
    poses,
    `  - \`idle_closed\` (optional): ${CLAY_STYLE_SPEC.optionalFrames.idle_closed}`,
    `- ${CLAY_STYLE_SPEC.minimalPackRule}`,
    "",
    "## How",
    "1. Draw idle first with your own image tool, then each pose you can. Cut the background to real transparency and scale each frame to the same square.",
    "2. Look at every frame yourself, large, on a light and on a dark ground: no letters, numbers or words anywhere (on a prop too), no floor shadow or leftover background, holes only where the figure really has them, the same character in every pose. The checks below measure pixels; only your eyes catch these.",
    `3. Write partner.json and figure/${FIGURE_FILE}.`,
    `4. Call \`partner_draft_check\` with the full path of your \`${DRAFT_FOLDER}\` folder (as \`pwd\` prints it, plus /${DRAFT_FOLDER}). It runs the kit's own checks (\`ducter partner figures check\` and \`ducter partner check\`) on the home and says what to fix; fix it and call it again until it checks out.`,
    o.redraw
      ? "5. Then report done in one short line in the user's language (e.g. 画好了：一只海盗船船长造型的企鹅). Ducter shows the user the figure in its states with one card and its Wear it (换上); never ask them yourself and never show the frames in your report."
      : "5. Then report done in one short line in the user's language (e.g. 画好了：一只泥塑猫头鹰). Ducter shows the user the figure in its states with one card and its Add it; never ask them yourself and never show the frames in your report.",
    "",
    "If the user asks for a change later in this task, change the files, check again and report done again: a new card replaces the old one.",
  ].join("\n");
}

export function createPartnerDrafts(d: PartnerDraftsDeps): PartnerDrafts {
  const root = join(d.dataDir, DRAFTS_DIR);
  const file = join(root, "drafts.json");
  const now = d.now ?? Date.now;
  const load = (): Saved => {
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as Saved;
      return raw && typeof raw.tasks === "object" ? raw : { tasks: {} };
    } catch {
      return { tasks: {} };
    }
  };
  const saved = load();
  const save = () => {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(saved, null, 2));
    renameSync(tmp, file);
  };
  const okId = (taskId: string) => /^[A-Za-z0-9_-]{1,64}$/.test(taskId);
  const versionDir = (taskId: string, n: number) => join(root, taskId, `v${n}`);
  /** A draft's checked frames by slug (a frame request decodes no PNG twice). */
  const assets = new Map<string, Extract<ReturnType<typeof validateCustomFigureDir>, { ok: true }>>();
  const bySlug =(slug: string): { taskId: string; rec: Rec } | undefined => {
    for (const [taskId, rec] of Object.entries(saved.tasks)) if (rec.n > 0 && draftSlug(taskId, rec.n) === slug) return { taskId, rec };
    return undefined;
  };

  /** Reads one file where the task works into `to`; false when it isn't there. */
  const fetchInto = async (taskId: string, path: string, to: string): Promise<{ ok: true } | { ok: false; why: string; missing: boolean }> => {
    const r = d.runner();
    if (!r?.fileOpen) return { ok: false, why: "files can't be read from where you work", missing: false };
    try {
      const ref = await r.fileOpen(path, taskId);
      const at = d.mediaPath(ref.id);
      if (!at) return { ok: false, why: `${path}: couldn't be kept`, missing: false };
      copyFileSync(at, to);
      return { ok: true };
    } catch (err) {
      const e = err as { code?: string; message?: string };
      const missing = e?.code === "missing";
      return { ok: false, why: missing ? `${path}: no such file` : `${path}: ${e?.code === "outside" ? "only files in your working folder can be read" : (e?.message ?? "couldn't be read")}`, missing };
    }
  };

  /** for "check" the copy is only checked and dropped; for "offer" it becomes the draft's next version. */
  const collect = async (taskId: string, folder: string, as: "check" | "offer"): Promise<DraftChecked> => {
    const rec = saved.tasks[taskId];
    if (!rec) return { ok: false, issues: ["This task isn't drawing a partner."] };
    const base = folder.replace(/[\\/]+$/, "");
    if (!base) return { ok: false, issues: [`Give the full path of your ${DRAFT_FOLDER} folder.`] };
    const n = rec.n + 1;
    const dir = as === "offer" ? versionDir(taskId, n) : join(root, taskId, "check");
    const fig = join(dir, "figure");
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(fig, { recursive: true, mode: 0o700 });
    const issues: string[] = [];
    const sep = base.includes("\\") && !base.includes("/") ? "\\" : "/";
    const at = (...p: string[]) => [base, ...p].join(sep);
    const pj = await fetchInto(taskId, at("partner.json"), join(dir, "partner.json"));
    if (!pj.ok) issues.push(pj.missing ? `Missing ${DRAFT_FOLDER}/partner.json.` : pj.why);
    const fj = await fetchInto(taskId, at("figure", FIGURE_FILE), join(fig, FIGURE_FILE));
    if (!fj.ok) issues.push(fj.missing ? `Missing ${DRAFT_FOLDER}/figure/${FIGURE_FILE}.` : fj.why);
    let ext = "png";
    const idle = await fetchInto(taskId, at("figure", "idle.png"), join(fig, "idle.png"));
    if (!idle.ok) {
      const webp = await fetchInto(taskId, at("figure", "idle.webp"), join(fig, "idle.webp"));
      if (webp.ok) ext = "webp";
      else issues.push(idle.missing ? `Missing ${DRAFT_FOLDER}/figure/idle.png.` : idle.why);
    }
    for (const pose of [...PARTNER_POSES.filter((p) => p !== "idle"), "idle_closed"]) {
      const got = await fetchInto(taskId, at("figure", `${pose}.${ext}`), join(fig, `${pose}.${ext}`));
      if (!got.ok && !got.missing) issues.push(got.why);
    }
    if (issues.length) {
      rmSync(dir, { recursive: true, force: true });
      return { ok: false, issues };
    }
    const v = validateCustomFigureDir(fig);
    if (!v.ok) issues.push(...v.issues.map((i) => `figure: ${i}`));
    let bp: PartnerBlueprint | undefined;
    const notes: string[] = [];
    try {
      const raw = JSON.parse(readFileSync(join(dir, "partner.json"), "utf8")) as Record<string, unknown>;
      if (raw && typeof raw === "object" && "figure" in raw) {
        delete raw.figure;
        notes.push("`figure` in partner.json was left out: Ducter sets it to the figure you drew.");
      }
      const b = validatePartnerBlueprint(raw);
      if (!b.ok) issues.push(...b.issues.map((i) => `partner.json: ${i}`));
      else {
        bp = b.blueprint;
        notes.push(...b.warnings);
        const other = d.partners.byName(bp.name);
        if (other && other.id !== (rec.target?.id ?? rec.added)) issues.push(`partner.json: the user already has a partner called "${other.name}"; pick another name.`);
        // D860: a redraw dresses the partner it was asked for; it never renames it.
        if (rec.target && bp.name !== rec.target.name) issues.push(`partner.json: a redraw keeps this partner's name "${rec.target.name}"; only its figure changes.`);
      }
    } catch (err) {
      issues.push(`partner.json: ${(err as Error).message}`);
    }
    if (issues.length || !v.ok || !bp) {
      rmSync(dir, { recursive: true, force: true });
      return { ok: false, issues };
    }
    rec.folder = base;
    if (as === "check") {
      rmSync(dir, { recursive: true, force: true });
      save();
      return { ok: true, blueprint: bp, figure: { slug: draftSlug(taskId, n), ...v.info }, dir, notes };
    }
    // This version is the draft now; the ones before it go.
    rec.n = n;
    save();
    for (const ent of readdirSync(join(root, taskId))) if (ent !== `v${n}`) rmSync(join(root, taskId, ent), { recursive: true, force: true });
    assets.clear();
    return { ok: true, blueprint: bp, figure: { slug: draftSlug(taskId, n), ...v.info }, dir, notes };
  };

  const offer = (taskId: string, got: Extract<DraftChecked, { ok: true }>) => {
    const rec = saved.tasks[taskId]!;
    const ds = d.decisions();
    // A changed draft asks again: the card of the draft before it closes.
    if (rec.decisionId && ds?.isPending(rec.decisionId)) ds.close(rec.decisionId);
    const w = words(DRAFT_WORDS, d.lang());
    const bp = got.blueprint;
    // D860: a redraw's card describes the partner as it stands (its own name, what it looks after,
    // how it talks); the drawing task only supplied the figure.
    const who = rec.target ? d.partners.get(rec.target.id) : undefined;
    const about = who ? who.about : bp.about;
    const style = who ? who.profile?.style : bp.profile?.style;
    const look = who ? who.look : bp.look;
    const ask: PartnerDraftAsk = {
      taskId,
      name: who?.name ?? bp.name,
      ...(about ? { about } : {}),
      ...(style ? { style } : {}),
      ...(look ? { look } : {}),
      ...(who ? { target: { id: who.id, name: who.name } } : {}),
      figure: got.figure,
    };
    const decisionId = "d_" + crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    d.log.append({
      stream: channelOf(rec.persona),
      origin: "system",
      kind: "decision",
      ...(rec.persona !== DEFAULT_PARTNER ? { persona: rec.persona } : {}),
      body: {
        decisionId,
        question: fill(who ? w.redrawQuestion : w.question, { name: ask.name }),
        goLabel: who ? w.redrawGo : w.go,
        holdLabel: w.hold,
        // The person's own tap only: it writes their home and adds a voice to their conversations.
        defaultOption: "hold",
        reversible: false,
        partnerDraft: ask,
      },
    });
    rec.decisionId = decisionId;
    rec.sentBack = 0;
    save();
  };

  const sendBack = (taskId: string, issues: string[]) => {
    const rec = saved.tasks[taskId];
    if (!rec || (rec.sentBack ?? 0) >= DRAFT_SEND_BACKS) return;
    rec.sentBack = (rec.sentBack ?? 0) + 1;
    save();
    const text = `Ducter checked your partner draft and can't show it to the user yet:\n${issues.map((i) => `- ${i}`).join("\n")}\nFix these in your ${DRAFT_FOLDER} folder, call partner_draft_check until it checks out, then report done again.`;
    void d.runner()?.send(taskId, text, "queue", "ducter", undefined, undefined, { cause: "result" }).catch(() => {});
  };

  const onDone = async (taskId: string) => {
    const rec = saved.tasks[taskId];
    if (!rec) return;
    if (!rec.folder) return sendBack(taskId, [`Call partner_draft_check with the full path of your ${DRAFT_FOLDER} folder first.`]);
    const got = await collect(taskId, rec.folder, "offer");
    if (got.ok) offer(taskId, got);
    else sendBack(taskId, got.issues);
  };

  const re = (taskId: string) => {
    const rec = saved.tasks[taskId];
    if (!rec?.decisionId) return;
    // D860: a redraw whose partner is gone has nothing to stand on again.
    if (rec.target && !d.partners.get(rec.target.id)) return;
    // The card asked again (a refused Add it): a fresh one for the same draft.
    const dir = versionDir(taskId, rec.n);
    const v = validateCustomFigureDir(join(dir, "figure"));
    let bp: PartnerBlueprint | undefined;
    try {
      const raw = JSON.parse(readFileSync(join(dir, "partner.json"), "utf8")) as Record<string, unknown>;
      delete raw.figure;
      const b = validatePartnerBlueprint(raw);
      if (b.ok) bp = b.blueprint;
    } catch {}
    if (v.ok && bp) offer(taskId, { ok: true, blueprint: bp, figure: { slug: draftSlug(taskId, rec.n), ...v.info }, dir, notes: [] });
  };

  const add: PartnerDrafts["add"] = (decisionId) => {
    const card = d.decisions()?.get(decisionId);
    const ask = card?.partnerDraft;
    if (!ask) return { ok: false, error: "not a drawn partner's card" };
    const rec = saved.tasks[ask.taskId];
    if (!rec || draftSlug(ask.taskId, rec.n) !== ask.figure.slug) return { ok: false, error: "that draft was replaced by a newer one" };
    const dir = versionDir(ask.taskId, rec.n);
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(readFileSync(join(dir, "partner.json"), "utf8")) as Record<string, unknown>;
    } catch {
      return { ok: false, error: "the draft is gone" };
    }
    delete raw.figure;
    const b = validatePartnerBlueprint(raw);
    if (!b.ok) return { ok: false, error: b.issues.join(" ") };
    // D860: a redraw puts the new figure on the partner it was asked for and changes nothing else of
    // it: its name, what it looks after, how it talks, its memory and its conversations stay.
    const tgt = ask.target;
    if (tgt) {
      if (!d.partners.get(tgt.id)) return { ok: false, error: "gone" };
      const slug = rec.installed ?? figureSlugFor(ask.figure.name || tgt.name, (s) => d.figures.has(s) || existsSync(join(d.figures.dir(), s)));
      const inst = d.figures.install(join(dir, "figure"), slug);
      if (!inst.ok) return { ok: false, error: inst.issues.join(" ") };
      rec.installed = slug;
      save();
      const r = d.partners.set(tgt.id, { figure: slug });
      if (!r.ok) return { ok: false, error: r.error };
      rec.added = tgt.id;
      save();
      return { ok: true, partnerId: tgt.id };
    }
    const already = rec.added ? d.partners.get(rec.added) : undefined;
    const sameName = d.partners.byName(b.blueprint.name);
    if (sameName && sameName.id !== already?.id) return { ok: false, error: "taken" };
    if (!already && d.partners.list().length >= PARTNERS_MAX) return { ok: false, error: "full" };
    // The CLI's `figures add` (idempotent): the same slug again for this draft, a free one first time.
    const slug = rec.installed ?? figureSlugFor(ask.figure.name || b.blueprint.name, (s) => d.figures.has(s) || existsSync(join(d.figures.dir(), s)));
    const inst = d.figures.install(join(dir, "figure"), slug);
    if (!inst.ok) return { ok: false, error: inst.issues.join(" ") };
    rec.installed = slug;
    save();
    // The CLI's `import` (idempotent): adds it, or brings the one this draft made up to this draft.
    const bp: PartnerBlueprint = { ...b.blueprint, figure: slug };
    const r = already && already.name !== bp.name ? (d.partners.set(already.id, { name: bp.name }), importBlueprint(d.partners, bp, "import")) : importBlueprint(d.partners, bp, "import");
    if (!r.ok) return { ok: false, error: r.error };
    rec.added = r.partner.id;
    save();
    return { ok: true, partnerId: r.partner.id };
  };

  const off = d.log.subscribe((e: LogEvent) => {
    if (e.kind === "report") {
      const r = e.body as Bodies["report"];
      if (r.state === "done" && saved.tasks[r.taskId]) void onDone(r.taskId).catch((err) => console.warn(`[partner-draft] ${r.taskId}:`, (err as Error).message));
      return;
    }
    if (e.kind === "decision_resolved") {
      const r = e.body as Bodies["decision_resolved"];
      if (r.option !== "go" || r.by === "ended") return;
      const card = d.decisions()?.get(r.decisionId);
      if (!card?.partnerDraft) return;
      // After the dispatch: the decision's own bookkeeping first.
      queueMicrotask(() => {
        const out = add(r.decisionId);
        if (out.ok) return;
        console.warn(`[partner-draft] Add it refused (${out.error})`);
        // Never a silent no: the card stands again, and says the cap itself when that was why.
        re(card.partnerDraft!.taskId);
      });
    }
  });

  return {
    async start(persona, a) {
      const looks = String(a.looks ?? "").trim();
      if (!looks) return { ok: false, error: "looks is the user's words for how it looks." };
      // D860: to = a partner the person already has, whose look is redrawn (its name and the rest stay).
      const to = a.to?.trim();
      const redraw = to ? d.partners.byName(to) : undefined;
      if (to && !redraw) return { ok: false, error: `no partner called "${to}" (partners now: ${d.partners.list().map((p) => p.name).join(", ")})` };
      if (!redraw && d.partners.list().length >= PARTNERS_MAX) return { ok: false, error: `the user already has ${PARTNERS_MAX} partners, the most a home has` };
      const name = redraw ? redraw.name : a.name?.trim() ? [...a.name.trim()].slice(0, PARTNER_NAME_MAX).join("") : undefined;
      if (!redraw && name && d.partners.byName(name)) return { ok: false, error: `the name is taken (partners now: ${d.partners.list().map((p) => p.name).join(", ")})` };
      const r = d.runner();
      if (!r) return { ok: false, error: "tasks can't be opened right now" };
      const lang = d.lang();
      const asker = d.partners.get(persona)?.name ?? d.partners.get(DEFAULT_PARTNER)?.name ?? "Ducter";
      const w = words(DRAFT_WORDS, lang);
      const what = [...(name ?? looks)].slice(0, 40).join("");
      // A redraw keeps the partner's own words, so what it looks after is never taken from the ask.
      const about = !redraw && a.about?.trim() ? [...a.about.trim()].slice(0, PARTNER_ABOUT_MAX).join("") : undefined;
      try {
        const card = await r.openTask({
          persona,
          title: redraw ? fill(w.redrawTitle, { name: redraw.name }) : fill(w.title, { what }),
          brief: draftBrief({ asker, ...(name ? { name } : {}), ...(about ? { about } : {}), looks: [...looks].slice(0, 400).join(""), lang, ...(redraw ? { redraw: redraw.name } : {}) }),
          language: lang,
          needs: { draw: true },
        });
        if (!okId(card.taskId)) return { ok: false, error: "the task couldn't be opened" };
        saved.tasks[card.taskId] = { persona, at: new Date(now()).toISOString(), ...(name ? { name } : {}), ...(about ? { about } : {}), looks, n: 0, ...(redraw ? { target: { id: redraw.id, name: redraw.name } } : {}) };
        save();
        return { ok: true, taskId: card.taskId };
      } catch (err) {
        return { ok: false, error: (err as Error).message || "the task couldn't be opened" };
      }
    },
    isDraftTask: (taskId) => !!taskId && !!saved.tasks[taskId],
    async check(taskId, folder) {
      if (!saved.tasks[taskId]) return { ok: false, issues: ["This task isn't drawing a partner."] };
      saved.tasks[taskId]!.folder = String(folder ?? "").trim() || saved.tasks[taskId]!.folder;
      save();
      return collect(taskId, saved.tasks[taskId]!.folder ?? "", "check");
    },
    resolveAsset(slug, pose) {
      if (!slug.startsWith(DRAFT_FIGURE_PREFIX)) return undefined;
      const hit = bySlug(slug);
      if (!hit) return undefined;
      let v = assets.get(slug);
      if (!v) {
        const checked = validateCustomFigureDir(join(versionDir(hit.taskId, hit.rec.n), "figure"));
        if (!checked.ok) return undefined;
        assets.set(slug, (v = checked));
      }
      const chosen = v.files[pose] ?? v.files.idle;
      if (!chosen) return undefined;
      return { path: chosen, type: v.info.format === "webp" ? "image/webp" : "image/png" };
    },
    add,
    stop: off,
  };
}
