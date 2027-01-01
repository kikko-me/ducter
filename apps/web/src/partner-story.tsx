// D322: Settings › 伙伴 / Partner as one story on D273's grid, the same as the Mac's
// (apps/desktop/internal/views/loadout.go): what it thinks with (one row, the switch and the model
// only where there is a choice, the reassurance only then), who does the tasks (one row per signed-in
// AI agent, how Ducter picks, the override in a task), and one place to add another AI (an agent to
// sign in, or a pasted key) with what it would give. Coins at the tile size; the tray is on Devices.
import { accountKey, FREE_TIERS, HARNESSES, isHarnessId, moreAccounts, switchedOn, tasksDevice, tasksOn, tasksWhere, troubleWay, type AiTrouble, type TaskAccounts, type DeviceHarness, type DeviceView, type FreeBudget, type OutsideAgent, type PeersSettings, type StandingView } from "@ducter/protocol";
import { PARTNER_RESERVE, type RuleView } from "@ducter/protocol/src/loadout.ts";
import { words } from "@ducter/protocol/src/lang.ts";
import { unsaidKept } from "@ducter/protocol/src/write-told.ts";
import { useState } from "preact/hooks";
import { A } from "./app.ts";
import { landOn } from "./set-land.ts";
import { useBackup } from "./backup-settings.tsx";
import { forgotSaid, joined } from "./backup-words.ts";
import { Coin } from "./coin.tsx";
import { DecideRows, decideState } from "./quick-calls.tsx";
import { AddRow, Btn, DangerButton, OpenRow, Seg, Switch, Toggle } from "./controls.tsx";
import { Select } from "./menu.tsx";
import { KeyCard } from "./first-words.tsx";
import { Stone } from "./partners.tsx";
import { harnessName, modelName, day, padEnd, stamp, when } from "./format.ts";
import { accountName, AgentRow } from "./agent-setup.tsx";
import { GBlock, GConfirm, GFoot, GHead, GRow, Group, Said, say, Tile } from "./set-grid.tsx";
const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
/** D500: a rule as the partner wrote it ("后端的事 → Codex") with its arrow said in words: 后端的事：Codex. */
export const ruleWords = (text: string) => text.split("→").map((s) => s.trim()).join(t("loadout.rule.arrow"));
const pct = (f: number) => Math.round(f * 100);

/** The home's AI agents that can do tasks now: installed and signed in. */
export function readyAgents(): DeviceHarness[] {
  return (A.agents ?? []).filter((h) => h.installed && h.loggedIn);
}

/** D820 (where.md §21): the agents' other accounts on the home, each a row of its own. */
export function homeAccounts(): DeviceHarness[] {
  return (A.devices ?? []).find((d) => d.home)?.accounts ?? [];
}

export const webOptIn = (h: string) => (isHarnessId(h) ? A.settings?.taskAccounts?.[h]?.web === true : false);

/** Names in a row: hel, Mac mini 和 MacBook / hel, Mac mini and MacBook. */
const nameList = (xs: string[]) => (xs.length > 1 ? xs.slice(0, -1).join(t("said.tasks.web.sep")) + t("card.via.and") + xs[xs.length - 1] : (xs[0] ?? ""));

/**
 * D1218 (#972): where an agent may do tasks, for its row in the partner's list. on: on at least one
 * computer it is ready on; line: when that is only some of them, which (the shorter way to say it).
 */
export function tasksRow(h: Pick<DeviceHarness, "harness" | "slot">, accounts: TaskAccounts, devices: DeviceView[] = A.devices ?? []): { on: boolean; line: string; many: boolean } {
  // An extra account is on the home only, with its own switch.
  if (h.slot) return { on: switchedOn(accounts[accountKey(h.harness, h.slot)], "local"), line: "", many: false };
  const at = devices.filter((d) => d.kind !== "phone" && d.harnesses.some((x) => x.harness === h.harness && x.installed && x.loggedIn));
  const w = tasksWhere(accounts, h.harness, undefined, at.length ? at.map(tasksDevice) : ["local"]);
  const names = (ids: string[]) => nameList(at.filter((d) => ids.includes(tasksDevice(d))).map((d) => d.name));
  const line = !w.on.length || !w.off.length ? "" : w.off.length < w.on.length ? t("loadout.acct.tasks.not", names(w.off)) : t("loadout.acct.tasks.only", names(w.on));
  return { on: w.on.length > 0, line, many: at.length > 1 };
}

/**
 * D777 (issue #365): the signed-in AI agents that can work on web pages, on a computer that
 * browses and can be reached; with `onlyOn`, only those whose Use it for tasks is on in `accounts`.
 * The same two gates the home's ranking holds a web-page task to (D416, D296).
 */
export function webAgents(devices: DeviceView[], accounts: TaskAccounts, onlyOn: boolean): string[] {
  const out: string[] = [];
  for (const d of devices) {
    if (d.kind === "phone" || d.state === "unreachable" || d.abilities.find((a) => a.id === "web")?.state !== "on") continue;
    for (const h of d.harnesses) {
      if (!h.installed || !h.loggedIn || (h.noWebTasks && accounts[h.harness]?.web !== true) || h.trouble?.kind === "root") continue;
      if (onlyOn && !tasksOn(accounts, h.harness, undefined, tasksDevice(d))) continue;
      if (!out.includes(h.harness)) out.push(h.harness);
    }
  }
  return out;
}

/**
 * D777 (#365): the partner's word when Use it for tasks goes off for `harness`: the plain one,
 * or, when that leaves no AI agent that can work on web pages, that, and which to turn back on.
 */
export function saidTasksOff(harness: string, accounts: TaskAccounts, devices: DeviceView[] = A.devices ?? []): string {
  const agent = harnessName(harness);
  const next = { ...accounts, [harness]: { ...(accounts[harness]?.web ? { web: true } : {}), enabled: false } };
  if (!webAgents(devices, accounts, true).length || webAgents(devices, next, true).length) return t("said.tasks.off", agent);
  const names = webAgents(devices, next, false).map(harnessName);
  const list = names.length > 1 ? names.slice(0, -1).join(t("said.tasks.web.sep")) + t("said.tasks.web.or") + names[names.length - 1] : names[0] ?? agent;
  return t("said.tasks.off.noweb", agent, list);
}

/** The home said what it has, and nothing on it can think. */
export function noBrain(): boolean {
  const hs = A.agents ?? [];
  return hs.length > 0 && !hs.some((h) => h.installed && h.loggedIn && h.canBePartner);
}

/** D435: its own agent held (the home's settings.brainNow.held), or undefined. */
export function brainHeld() {
  return A.brainNow?.held;
}

/** D435: when it answers on its own agent again, in words ("20:53", "明天 9:00"); "" with no time known. */
export function heldAt(h: NonNullable<ReturnType<typeof brainHeld>>): string {
  return h.resetKnown ? stamp(A.L, h.until) : "";
}

/**
 * D1224 (#980): under a line that says why the AI couldn't answer: the way to mend it, and 看看为什么 /
 * See why, the provider's own short reason a tap away (the same fold as a task that couldn't start).
 * `here`: on Settings › Partner, where what it thinks with is the row above.
 */
export function TroubleWhy({ t: x, here }: { t: AiTrouble; here?: boolean }) {
  const [open, setOpen] = useState(false);
  const way = troubleWay(x);
  const go = way === "devices" ? { label: t("nav.devices.label"), to: () => A.openSettings("devices") } : way && !here ? { label: t("ai.trouble.go"), to: () => landOn("partner", [t("loadout.brain.title"), t("loadout.brain.title.default")]) } : undefined;
  if (!go && !x.detail) return null;
  return (
    <div class="ai-why">
      <div class="btns">
        {go && <Btn kind="text" size="sm" flush chev label={go.label} onClick={go.to} />}
        {x.detail && <Btn kind="text" size="sm" flush expanded={open} label={t(open ? "cant.why.close" : "cant.why")} onClick={() => setOpen(!open)} />}
      </div>
      {open && <p>{x.detail}</p>}
    </div>
  );
}

/** D435: the one line under what it thinks with while its own agent is held. */
export function heldLine(h: NonNullable<ReturnType<typeof brainHeld>>): string {
  if (h.say) return words(h.say, A.L.lang);
  const at = heldAt(h);
  // D449: a free key's cap: the provider by name, its own reset and the paid way.
  if (h.free && at && h.why !== "error") {
    const name = FREE_TIERS[h.free].name;
    if (h.why === "rate_limited") return t("loadout.brain.wait.free.minute", name, at);
    return h.waits ? t("loadout.brain.wait.free", name, at, t(`loadout.free.more.${h.free}`)) : t("loadout.brain.held.free", name, at);
  }
  if (h.waits) return h.why === "quota" ? (at ? t("loadout.brain.wait.quota", at) : t("loadout.brain.wait.quota.soon")) : t(h.why === "rate_limited" ? "loadout.brain.wait.throttle" : "loadout.brain.wait.error");
  const from = harnessName(h.from);
  return h.why === "quota" ? (at ? t("loadout.brain.held.quota", from, at) : t("loadout.brain.held.quota.soon", from)) : t(h.why === "rate_limited" ? "loadout.brain.held.throttle" : "loadout.brain.held.error", from);
}

/** D449: Settings › Partner's line on a free key: about how many are left today, or when the day is back. */
export function budgetLine(b: FreeBudget): string {
  const name = FREE_TIERS[b.provider].name;
  if (b.out) return t("loadout.budget.out", name, stamp(A.L, b.resetsAt));
  return b.left !== undefined ? t("loadout.budget.left", name, b.left) : t("loadout.budget.page", name);
}

function brainNow() {
  return A.brainNow ?? A.settings?.brain ?? { harness: "claude-code", model: "opus" };
}

/** 做事的's head mark when the partner picks for each task: its own figure, as the pane's head shows it. */
function PickTile() {
  const sp = A.speakerFor();
  return (
    <Tile>
      <Stone look={sp.wear.look ?? "sand"} figure={sp.wear.figure} size={40} who={sp.name} />
    </Tile>
  );
}

function AgentTile({ harness, off = false, enter = false }: { harness: string; off?: boolean; enter?: boolean }) {
  return (
    <Tile enter={enter}>
      <Coin harness={harness} size={40} off={off} />
    </Tile>
  );
}

const KeyMark = () => (
  <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
      <circle cx="15" cy="20" r="5" />
      <path d="M20 20h11M27 20v4.5M30.5 20v3.5" />
    </g>
  </svg>
);

/** An agent's limit as one phrase, or "" when it says none. */
/** A row's name in a line that names it: the agent, or with two of one agent, whose account. */
export function rowName(h: DeviceHarness, rows: DeviceHarness[]): string {
  if (!rows.some((x) => x !== h && x.harness === h.harness)) return harnessName(h.harness);
  return h.slot ? accountName(h) : h.who || t("loadout.acct.yours.of", harnessName(h.harness));
}

function limitWords(h: DeviceHarness | undefined, brain: boolean): string {
  const al = h?.allowance;
  if (!al) return "";
  if (brain && al.left <= PARTNER_RESERVE) return t("loadout.left.reserve", pct(al.left));
  return al.resetsAt ? t("loadout.left.back", pct(al.left), when(A.L, al.resetsAt)) : t("loadout.left", pct(al.left));
}

/** 想事情用 / What it thinks with. Batch B: one card collapsed to its state line — the model only,
 *  no quota (the allowance is said once, on 做事的's row); the row is the act. */
export function ThinksSection() {
  const s = A.settings;
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  if (!s) return null;
  // D536: with more than one partner this is the default every partner without its own follows.
  const many = (A.partners?.length ?? 0) > 1;
  const title = many ? t("loadout.brain.title.default") : t("loadout.brain.title");
  if (noBrain())
    return (
      <section class="set">
        <h3>{title}</h3>
        <Group label={title}>
          <GHead tile={null} name={t("loadout.brain.none")} line={t("loadout.brain.none.line")} />
        </Group>
      </section>
    );
  const b = brainNow();
  const h = (A.agents ?? []).find((x) => x.harness === b.harness);
  const others = readyAgents().filter((x) => x.canBePartner && x.harness !== b.harness);
  // D150: the models come from the home (settings.brainNow), never a list of the phone's own.
  const models = A.brainNow?.harness === b.harness ? A.brainNow.models : [];
  const joined = (xs: (string | null | undefined)[]) => xs.filter(Boolean).join("\n");
  const notes: string[] = [];
  // D435: its own agent held: that comes first, said plainly (the person may be wondering why it changed).
  const held = brainHeld();
  if (held) notes.push(heldLine(held));
  if (!models.length) notes.push(t("loadout.model.default.line"));
  // Auto: the person never chose; the setting is only Ducter's default.
  if (!held && A.brainNow && !A.brainNow.auto && s.brain?.harness && s.brain.harness !== b.harness) notes.push(t("loadout.brain.fallback", harnessName(s.brain.harness)));
  // D449: on a free key, the day's readout and that results aren't looked over again, instead of "paid per use".
  const budget = A.brainNow?.budget;
  if (budget) {
    if (!held?.free) notes.push(budgetLine(budget));
    notes.push(t("loadout.budget.look"));
  } else if (h?.billing === "usage") notes.push(t("loadout.brain.key"));
  const setBrain = (harness: string, model?: string, label?: string) => {
    const m = model ?? (A.agents ?? []).find((x) => x.harness === harness)?.models?.[0]?.id;
    A.setSettings({ brain: { harness: harness as never, ...(m ? { model: m } : {}) } });
    say("brain", t("said.brain", label ?? harnessName(harness)));
  };
  // D390: no model named, the agent's own default is the one in use (Codex's live list says which).
  const model = models.find((m) => m.id === b.model) ?? models.find((m) => m.default) ?? models[0];
  // The tier table's word where it knows the model; its own default said as that; else no line.
  const modelLine = (m: { label: string; id: string; kind?: string; default?: true }) =>
    m.kind ? t(m.kind === "fast" ? "loadout.model.line.fast" : "loadout.model.line.smart", m.label || m.id) : m.default ? t("loadout.model.line.default", m.label || m.id, harnessName(b.harness)) : undefined;
  const pickModel = (m: string) => m !== model?.id && setBrain(b.harness, m, t("loadout.brain.with", harnessName(b.harness), models.find((x) => x.id === m)?.label ?? m));
  // The state line: Batch B — the model, never an allowance ("the quota is said once, on 做事的's row").
  const state = model ? t("loadout.brain.line", harnessName(b.harness), model.label || model.id) : t("partners.thinks.with", harnessName(b.harness));
  return (
    <section class="set">
      <h3>{title}</h3>
      {many && <p class="g-note">{t("loadout.brain.default.note")}</p>}
      <Group label={title}>
        <OpenRow tile={<AgentTile harness={b.harness} />} title={state} line={open ? undefined : joined(notes)} end open={open} onClick={() => setOpen(!open)} />
        {/* D1224 (#980): the provider's own reason, one tap away. */}
        {held?.trouble && !open && <GBlock><TroubleWhy here t={held.trouble} /></GBlock>}
        {open && (
          <>
            <GRow tile={<AgentTile harness={b.harness} />} title={state} line={joined(notes) || undefined}>
              {choosing ? (
                <Btn kind="secondary" size="sm" label={t("loadout.cancel")} onClick={() => setChoosing(false)} />
              ) : (
                others.length > 0 && <Btn kind="secondary" size="sm" label={t("loadout.switch")} about={title} onClick={() => setChoosing(true)} />
              )}
            </GRow>
            {held?.trouble && <GBlock><TroubleWhy here t={held.trouble} /></GBlock>}
            {choosing &&
              others.map((o) => (
                <GRow key={o.harness} tile={<AgentTile harness={o.harness} />} title={harnessName(o.harness)} line={o.harness === "pi" && A.brainNow?.budget ? t("loadout.acct.free.short") : o.billing === "usage" ? t("loadout.acct.paid.short") : undefined}>
                  <Btn kind="secondary" size="sm" label={t("loadout.use")} about={harnessName(o.harness)} onClick={() => (setChoosing(false), setBrain(o.harness))} />
                </GRow>
              ))}
            {models.length > 1 && !choosing && model && (
              <GRow title={t("loadout.brain.model")} line={modelLine(model)}>
                {models.length <= SEG_MAX ? (
                  <Seg label={t("loadout.brain.model")} value={model.id} options={models.map((m) => ({ v: m.id, label: m.label || m.id }))} onPick={pickModel} />
                ) : (
                  /* D445: an agent's own longer list (Codex's six) as one pop-up at the row's right edge, as the reply language, never chips wrapping onto a second line. */
                  <Select label={t("loadout.brain.model")} value={model.id} options={models.map((m) => ({ v: m.id, label: m.label || m.id }))} onPick={pickModel} />
                )}
              </GRow>
            )}
            {/* D536: how hard it thinks, where the model names its levels (its own default first). */}
            {!choosing && model?.efforts?.length ? (
              <GRow title={t("newtask.effort")}>
                <Select
                  label={t("newtask.effort")}
                  value={b.effort && model.efforts.includes(b.effort) && (b.model ?? model.id) === model.id ? b.effort : ""}
                  options={[{ v: "", label: t("newtask.effort.default") }, ...model.efforts.map((e) => ({ v: e, label: t(`effort.${e}`) }))]}
                  onPick={(e) => {
                    A.setSettings({ brain: { harness: b.harness, model: model.id, ...(e ? { effort: e } : {}) } });
                    say("brain", t("said.effort", (e ? t(`effort.${e}`) : t("newtask.effort.default")).toLocaleLowerCase()));
                  }}
                />
              </GRow>
            ) : null}
            {(others.length > 0 || models.length > 1) && <GFoot note={t("loadout.brain.keep")} />}
          </>
        )}
      </Group>
      <Said k="brain" />
    </section>
  );
}

/** D390: up to this many models fit a segmented control; more (Codex's own list) are one pop-up (D445). */
export const SEG_MAX = 3;

/** 做事的 / Who does the tasks. Batch B: one card collapsed to its state line; the quota is said
 *  here once (the thinks card says only the model); the routing rules live in More's 做事的规则. */
export function TasksSection() {
  const s = A.settings;
  const [open, setOpen] = useState(false);
  if (!s) return null;
  const agents = readyAgents();
  if (!agents.length) return null; // 想事情用 already says nothing can; adding one is next
  // D820 (where.md §21): each other account of an agent is a row of its own, right after the
  // agent's own, with its own limit and its own Use it for tasks; one being signed in shows in place.
  const home = (A.devices ?? []).find((d) => d.home);
  const extra = homeAccounts();
  const ready = agents.flatMap((h) => [h, ...extra.filter((x) => x.harness === h.harness && x.installed && x.loggedIn)]);
  const pending = extra.filter((x) => !x.loggedIn);
  const offers = home && home.state === "awake" ? agents.filter((h) => moreAccounts(h.harness) && h.billing !== "usage") : [];
  const title = t("loadout.tasks.title");
  const b = brainNow();
  // D289/D296: a rule's removal asks in place, and its word waits for the home's rules frame.
  // D372: the built-in default per kind of work passed to 做事的规则 in More.
  const accounts = (s.taskAccounts ?? {}) as TaskAccounts;
  // Batch B: the quota, said once here: each ready agent's allowance in its own words, its name on
  // the line (the collapsed card has no per-agent row to say whose). The settings sweep: one agent per
  // line, and each agent's words stay with its own name (the filtered list was read by the unfiltered
  // index, so an agent with no allowance to say lent its name to the next one's).
  const quotas = ready.map((h) => (h.harness === "pi" && A.brainNow?.budget ? "" : h.billing === "usage" ? "" : limitWords(h, h.harness === b.harness)));
  const note = ready.length === 1 ? t("loadout.tasks.only", harnessName(ready[0]!.harness)) : t("loadout.tasks.how");
  const quotaLine = ready.map((h, i) => (quotas[i] ? t("loadout.quota", rowName(h, ready), quotas[i]) : "")).filter(Boolean).join("\n");
  return (
    <section class="set">
      <h3>{title}</h3>
      <Group label={title}>
        {/* Settings sweep 2: with one agent its coin (every task goes to it); with more, I pick, so the
            mark is the partner's own figure, never one agent's coin (it read as that agent chosen). */}
        <OpenRow tile={ready.length === 1 ? <AgentTile harness={ready[0]!.harness} /> : <PickTile />} title={note} line={quotaLine} keep end open={open} onClick={() => setOpen(!open)} />
        {open && (
          <>
            {ready.map((h) => {
              const agent = harnessName(h.harness);
              const key = accountKey(h.harness, h.slot);
              const lines: string[] = [];
              // D820: with two accounts of one agent, each row says whose it is.
              const two = ready.some((x) => x !== h && x.harness === h.harness);
              if (two) lines.push(h.slot ? accountName(h) : h.who || t("loadout.acct.yours"));
              // The billing stands on the row; the allowance was said once above.
              if (h.harness === "pi" && A.brainNow?.budget) lines.push(t("loadout.acct.free.short"));
              else if (h.billing === "usage") lines.push(t("loadout.acct.paid.short"));
              if (h.harness === b.harness && h.canBePartner && !h.slot) lines.push(t("loadout.acct.thinks"));
              // D536: the other partners that think with this agent of their own.
              const own = h.slot ? [] : (A.partners ?? []).filter((p) => p.brain?.harness === h.harness).map((p) => p.name);
              if (own.length) lines.push(t("partners.thinks.acct", own.join(t("partners.thinks.and"))));
              // D770 (#361): the other partners whose tasks go to this agent by their own default.
              const takes = h.slot ? [] : (A.partners ?? []).filter((p) => p.taskAgent === h.harness).map((p) => p.name);
              if (takes.length) lines.push(t("partners.tasks.acct", takes.join(t("partners.thinks.and"))));
              // D777 (#365): an agent that never takes web-page work says so beside its switch (D43).
              if (h.noWebTasks && !webOptIn(h.harness)) lines.push(t("switch.cant.webpages"));
              // D1218: on for some of its computers only: which, quietly. The switch here is every computer's.
              const where = tasksRow(h, accounts);
              if (where.line) lines.push(where.line);
              return (
                <GRow key={key} tile={<AgentTile harness={h.harness} />} title={agent} line={lines.join("\n") || undefined}>
                  {ready.length > 1 && (
                    <Switch
                      label={`${t("loadout.acct.tasks")}, ${two ? rowName(h, ready) : agent}`}
                      on={where.on}
                      onChange={(v) => (A.setSettings({ taskAccounts: { [key]: { enabled: v, everywhere: true } } }), say("tasks", v ? t(where.many ? "said.tasks.on.all" : "said.tasks.on", two ? rowName(h, ready) : agent) : h.slot ? t("said.tasks.off", rowName(h, ready)) : saidTasksOff(h.harness, accounts)))}
                    />
                  )}
                </GRow>
              );
            })}
            {/* D820: another account being signed in, in place, on the agent's own sign-in card. */}
            {home && pending.map((x) => <AgentRow key={accountKey(x.harness, x.slot)} dv={home} h={x} />)}
            {/* D820: where an account already shows, one more: 另一个 {agent} 账号. */}
            {home &&
              offers.map((h, i) => (
                <AddRow key={`more-${h.harness}`} label={t("loadout.acct.another", harnessName(h.harness))} help={i === 0 ? t("loadout.acct.another.line") : undefined} onClick={() => A.agentSetup(home.id, "login", { harness: h.harness, slot: "new" })} />
              ))}
            <GFoot note={t("loadout.tasks.override")} />
          </>
        )}
      </Group>
      <Said k="tasks" />
    </section>
  );
}

/** 做事的规则 / Task rules (Batch B, More): how tasks route to agents — the built-in defaults in
 *  literal words, the person's own rules, and one way to add another. */
function RulesRows() {
  const s = A.settings;
  const [removing, setRemoving] = useState("");
  if (!s) return null;
  const rules = A.rules ?? [];
  // D372: the built-in default per kind of work, in literal words (errands, then the rest).
  // A rule about errands (to an agent, or never one) speaks for them: its default row steps aside.
  // D510: New tasks start naming an agent speaks for the built-in default.
  const defaults = s.newTasks?.agent ? [] : A.ruleDefaults.filter((d) => d.work !== "errand" || !rules.some((r) => r.kinds?.includes("errand")));
  const nameOf = (d: { harness: string; model?: string }) => (d.model ? t("who.name", harnessName(d.harness), modelName(d.model)) : harnessName(d.harness));
  const rest = defaults.find((d) => d.work === "rest");
  return (
    <>
      {rules.map((r) =>
        removing === r.id ? (
          <GConfirm
            key={r.id}
            ask={t("loadout.rule.remove.ask", ruleWords(r.text))}
            keep={t("loadout.rule.remove.keep")}
            go={t("loadout.rule.remove")}
            about={ruleWords(r.text)}
            onKeep={() => setRemoving("")}
            onGo={() => {
              setRemoving("");
              A.send({ t: "rule_remove", id: r.id });
              // D296: what will now happen, once the home's rules no longer have it.
              A.sayAfter("tasks-rule", t("loadout.rule.removed", ruleWords(r.text)), () => !(A.rules ?? []).some((x) => x.id === r.id));
            }}
          />
        ) : (
          <GRow key={r.id} cls="one-line" tile={r.harness ? <AgentTile harness={r.harness} off={!!r.never} /> : undefined} title={ruleWords(r.text)} line={ruleTidy(r) || ruleCovers(r) || t(r.never ? "loadout.rule.line.never" : "loadout.rule.line")}>
            <DangerButton quiet label={t("loadout.rule.remove")} about={ruleWords(r.text)} onClick={() => setRemoving(r.id)} />
          </GRow>
        ),
      )}
      <Said k="tasks-rule" />
      {defaults.map((d) =>
        d.work === "errand" ? (
          <GRow key="default:errand" tile={<AgentTile harness={d.harness} />} title={t("loadout.default.errand", nameOf(d))} line={t("loadout.default.errand.line", rest ? padEnd(A.L, nameOf(rest)) : "")} />
        ) : (
          <GRow key="default:rest" tile={<AgentTile harness={d.harness} />} title={t("loadout.default.rest", nameOf(d))} line={t("loadout.default.rest.line")} />
        ),
      )}
      <AddRow label={t("loadout.rule.add")} help={rulesNear(A.rules?.length ?? 0, A.rulesMax) || t("loadout.rule.add.line")} onClick={() => A.tellRule()} />
    </>
  );
}

/** D510: the computers that run tasks (the home and the computers doing tasks for it), from the devices frame. */
export function taskComputers() {
  return (A.devices ?? []).filter((d) => d.kind !== "phone" && (d.home || d.harnesses.length > 0));
}

/** D510: the AI agents signed in somewhere tasks run, each once (the home's alone with one computer). */
export function taskAgents(): string[] {
  const comps = taskComputers();
  const hs = comps.length > 1 ? comps.flatMap((d) => d.harnesses) : readyAgents();
  return [...new Set(hs.filter((h) => h.installed && h.loggedIn && isHarnessId(h.harness) && HARNESSES[h.harness].task).map((h) => h.harness))];
}

/**
 * D690 (#276): the agents that can do tasks on one computer, from the devices frame (the same
 * source the device cards show: installed, signed in, a task agent). Undefined: every computer.
 */
export function agentsOn(dv: DeviceView | undefined): string[] {
  if (!dv) return taskAgents();
  return [...new Set(dv.harnesses.filter((h) => h.installed && h.loggedIn && isHarnessId(h.harness) && HARNESSES[h.harness].task).map((h) => h.harness))];
}

/** D690 (#276): the computer New tasks start names ("local" is the home), when it names one. */
/** D1063 (#771): the levels Settings offers for new tasks (each agent's model takes the nearest it has). */
export const NEW_TASK_EFFORTS = ["low", "medium", "high"] as const;

export function newTasksComputer(where: string | undefined): DeviceView | undefined {
  if (!where) return undefined;
  return taskComputers().find((d) => (d.home ? "local" : d.id) === where);
}

/**
 * D510: 新任务默认 / New tasks start: where every new task starts and who does it, set once. Shown
 * only where there is a choice (two computers, two agents); 自动 / Automatic is Ducter's own pick.
 * The partner's new_tasks tool writes the same setting from the person's words. Batch B: its rows
 * live in More, behind the one OpenRow 新任务默认.
 */
// D556: the agent picked here this visit, so its coin comes in with the pick (never on opening the page).
let whoPicked = "";

export function NewTasksSection() {
  const s = A.settings;
  if (!s) return null;
  const comps = taskComputers();
  const nt = s.newTasks ?? {};
  const name = A.S.personaName;
  const idOf = (d: { home: boolean; id: string }) => (d.home ? "local" : d.id);
  const whereOn = comps.find((d) => idOf(d) === nt.where);
  // D690 (#276): with a computer named, Who offers only the AIs signed in there (the device
  // card's own list); an AI not on it can't be picked for it, and the Add group below says how to
  // put one there. With 自动, every AI signed in where tasks run stays a choice.
  const agents = agentsOn(whereOn);
  const showWhere = comps.length > 1 || !!whereOn;
  const showWho = agents.length > 1 || (!!nt.agent && agents.includes(nt.agent));
  // D1063 (#771): the effort row is always there (one computer and one AI still think at some depth).
  const set = (next: { where?: string; agent?: string; effort?: string }) => A.setSettings({ newTasks: { ...(next.where ? { where: next.where } : {}), ...(next.agent ? { agent: next.agent as never } : {}), ...(next.effort ? { effort: next.effort } : {}) } });
  const pickWhere = (v: string) => {
    if (v === (nt.where ?? "")) return;
    const c = comps.find((d) => idOf(d) === v);
    // Moving the default to a computer that doesn't have the chosen AI clears it (D690, #276):
    // a pin that can't run there would only fall back at the task.
    const kept = !!nt.agent && agentsOn(c).includes(nt.agent);
    set({ ...nt, where: v || undefined, agent: kept ? nt.agent : undefined });
    const said = c ? t("said.newtasks.where", c.name) : t("said.newtasks.where.auto", name);
    say("newtasks", nt.agent && !kept ? `${said} ${t("said.newtasks.who.dropped", harnessName(nt.agent), c?.name ?? "")}` : said);
  };
  const pickWho = (v: string) => {
    if (v === (nt.agent ?? "")) return;
    set({ ...nt, agent: v || undefined });
    whoPicked = v;
    say("newtasks", v ? t("said.newtasks.who", harnessName(v)) : t("said.newtasks.who.auto", name));
  };
  const pickEffort = (v: string) => {
    if (v === (nt.effort ?? "")) return;
    set({ ...nt, effort: v || undefined });
    say("newtasks", v ? t("said.newtasks.effort", t(`effort.${v}`)) : t("said.newtasks.effort.default"));
  };
  const effortOpts = [{ v: "", label: t("newtasks.effort.default") }, ...NEW_TASK_EFFORTS.map((e) => ({ v: e, label: t(`effort.${e}`) }))];
  const whereOpts = [{ v: "", label: t("newtasks.auto") }, ...comps.map((d) => ({ v: idOf(d), label: d.name }))];
  const whoOpts = [{ v: "", label: t("newtasks.auto") }, ...agents.map((h) => ({ v: h, label: harnessName(h) }))];
  const control = (label: string, value: string, options: { v: string; label: string }[], onPick: (v: string) => void) =>
    options.length <= SEG_MAX ? <Seg label={label} value={value} options={options} onPick={onPick} /> : <Select label={label} value={value} options={options} onPick={onPick} />;
  return (
    <>
      {/* D556: no tile column while both are 自动; a picked agent's coin opens it for every row. */}
      {showWhere && (
        <GRow title={t("newtasks.where")} line={whereOn ? t("newtasks.where.on", whereOn.name) : t("newtasks.where.auto")}>
          {control(t("newtasks.where"), whereOn ? idOf(whereOn) : "", whereOpts, pickWhere)}
        </GRow>
      )}
      {showWho && (
        <GRow
          tile={nt.agent ? <AgentTile harness={nt.agent} enter={nt.agent === whoPicked} /> : undefined}
          title={t("newtasks.who")}
          /* Batch B: the instructing note is out; with no pick the control says 自动 and the line says nothing more. */
          line={nt.agent ? t("newtasks.who.on", harnessName(nt.agent)) : whereOn ? t("newtasks.who.auto.here", whereOn.name) : undefined}
        >
          {control(t("newtasks.who"), nt.agent ?? "", whoOpts, pickWho)}
        </GRow>
      )}
      <GRow title={t("newtasks.effort")} line={nt.effort ? t("newtasks.effort.line.on", t(`effort.${nt.effort}`)) : t("newtasks.effort.line.default")}>
        {control(t("newtasks.effort"), nt.effort ?? "", effortOpts, pickEffort)}
      </GRow>
      <GFoot note={t("newtasks.foot")} />
      <Said k="newtasks" />
    </>
  );
}

/** Batch B: 新任务默认's one line on the More row, when something was set. */
export function newTasksState(): string {
  if (!A.settings) return "";
  const nt = A.settings.newTasks;
  // The settings sweep: nothing set reads as what happens then, never a blank row.
  if (!nt) return t("newtasks.state.auto");
  const parts = [];
  if (nt.where) {
    const c = taskComputers().find((d) => (d.home ? "local" : d.id) === nt.where);
    if (c) parts.push(c.name);
  }
  if (nt.agent) parts.push(harnessName(nt.agent));
  if (nt.effort) parts.push(t("newtasks.effort.state", t(`effort.${nt.effort}`)));
  // Settings sweep 2 (D291): where and who are two facts, one per line, never joined with 、.
  return parts.length ? parts.join("\n") : t("newtasks.state.auto");
}

/**
 * 再添一个 AI agent / Add another AI agent (添一个 / Add an AI agent while none is ready): the
 * subscription agents not signed in yet and a pasted key, said once. D690 (#276): with 新任务默认
 * naming a computer, the list is that computer's own (the device card's list, never re-detected):
 * an AI already on it — installed and signed in — is not offered to be put there; 去装上 becomes
 * 去登录 once it is installed there; one signed in only elsewhere is offered for this computer.
 */
export function AddSection() {
  const [open, setOpen] = useState(false);
  const s = A.settings;
  if (!s) return null;
  const name = A.S.personaName;
  const whereOn = newTasksComputer(s.newTasks?.where);
  const computer = whereOn ?? taskComputers().find((d) => d.home);
  const computerName = computer?.name ?? A.homeName ?? "";
  // An AI installed and signed in here has nothing to add; one signed in only elsewhere says the
  // computer doesn't have it. `readyAgents()` falls back to the home's own list (one computer).
  const hs = computer && computer.harnesses.length ? computer.harnesses : (A.agents ?? []);
  const n = whereOn ? agentsOn(whereOn).length : readyAgents().length;
  const note = n === 0 ? t("loadout.add.none") : n === 1 ? t("loadout.add.one") : t("loadout.add.more");
  // Nothing to add "another" to yet: the first one is just "an AI agent".
  const title = t(n === 0 ? "loadout.add.title.first" : "loadout.add.title");
  const missing = hs.filter((h) => !h.loggedIn && (h.harness === "claude-code" || h.harness === "codex"));
  return (
    <section class="set">
      <h3>{title}</h3>
      {/* Pass 5: with no AI agent yet, 想事情用's card above already says what adding one does; said once. */}
      {!noBrain() && <p class="g-note">{note}</p>}
      <Group label={title}>
        {missing.map((h) => {
          const agent = harnessName(h.harness);
          const line = h.installed ? t("loadout.add.signin", computerName) : whereOn ? t("loadout.add.install.here", computerName) : t("loadout.add.install");
          return (
            <GRow key={h.harness} tile={<AgentTile harness={h.harness} off />} title={agent} line={line}>
              <Btn kind="secondary" size="sm" label={t(h.installed ? "loadout.add.signin.go" : "loadout.add.install.go")} about={agent} onClick={() => A.openSettings("devices")} />
            </GRow>
          );
        })}
        <GRow tile={<Tile mark><KeyMark /></Tile>} title={t("key.settings.row")} line={open ? undefined : t("key.paste.instead.note")}>
          {open ? <Btn kind="secondary" size="sm" label={t("key.paste.back")} onClick={() => setOpen(false)} /> : <Btn kind="secondary" size="sm" label={t("key.paste.check.open")} onClick={() => setOpen(true)} />}
        </GRow>
        {open && (
          <GBlock>
            <KeyCard inSettings />
          </GBlock>
        )}
      </Group>
    </section>
  );
}

// ---------- Batch B: 更多 / More, the tier for a home with its own AI agents ----------

/** 额度用完的时候 / When a limit runs out (D297): the same setting as the switch under a task's limit card. */
function HandoffRows() {
  const s = A.settings;
  if (!s) return null;
  return (
    <>
      <Toggle
        label={t("handoff.row")}
        help={t("handoff.help")}
        checked={!!s.limitHandoff}
        onChange={(v) => (A.setSettings({ limitHandoff: v }), say("handoff", t(v ? "said.handoff.on" : "said.handoff.off")))}
      />
      <Said k="handoff" />
    </>
  );
}

/**
 * Settings pass 9 (D857's leftover): the colleague switch (D846) is about an Auto that colleagues
 * hand work to, so it shows once one has an inbox here (a Keep with an address, or an older home's
 * helper), or while it is on (so it can be turned off). Before, a person with no Auto and no
 * colleagues read a switch about colleagues' partners that could do nothing.
 */
export function colleaguesShown(): boolean {
  const s = A.settings;
  if (s?.peers?.knowledgeAsks) return true;
  const oh = A.S.onHand;
  return !!oh?.keeps?.some((k) => k.address) || !!oh?.helpers?.length;
}

/** D846: 夜里可以替你问同事的伙伴 / At night, ask colleagues' partners for you (peers.knowledgeAsks). */
export function NightAsksRow() {
  const s = A.settings;
  if (!s) return null;
  return (
    <>
      <Toggle
        label={t("nightasks.row")}
        help={t("nightasks.help")}
        checked={!!s.peers?.knowledgeAsks}
        onChange={(v) => (A.setSettings({ peers: { reach: "own", trusted: [], muted: [], ...s.peers, knowledgeAsks: v } satisfies PeersSettings }), say("nightasks", t(v ? "said.nightasks.on" : "said.nightasks.off")))}
      />
      <Said k="nightasks" />
    </>
  );
}

/** D300/D327: an outside agent's familiar name (the Mac's agentName: the thirds are its words). */
const AGENT_NAMES: Record<string, string> = { "claude-code": "Claude Code", codex: "Codex", pi: "pi" };
const agentNameOf = (a: string) => AGENT_NAMES[a] ?? a;

/** 你的 AI agent 留下的记录 / What your AI agents keep: one switch for reading them at all (D327: Past
 *  tasks, and a look the person asked for), the agents Past tasks hides (D299), the folders left out (D327). */
function RecordsRows() {
  const f = A.S.first;
  const kept = useBackup()?.view; // D1212: what is forgotten here leaves the backups too
  if (!f) return null;
  const looks = f.looks !== false;
  const hidden = (f.outsideHidden ?? []) as OutsideAgent[];
  const folders = f.outsideFolders ?? [];
  const computer = f.computer ?? t("first.here");
  const setLooks = (on: boolean) => {
    A.send({ t: "local_agents", on });
    f.looks = on;
    say("records", on ? t("said.records.on") : joined(A.L, t("said.records.off"), forgotSaid(A.L, kept)));
    A.changed();
  };
  const show = (agent: OutsideAgent) => {
    A.send({ t: "outside_hide", agent, hidden: false });
    f.outsideHidden = hidden.filter((x) => x !== agent);
    say("records", t("said.records.shown", agentNameOf(agent)));
    A.changed();
  };
  const showFolder = (path: string) => {
    A.send({ t: "outside_folder", path, hidden: false });
    f.outsideFolders = folders.filter((x) => x !== path);
    say("records", t("said.records.folder", path));
    A.changed();
  };
  return (
    <>
      <Toggle label={t("records.look")} how={t("records.look.help", computer)} checked={looks} onChange={setLooks} />
      {looks &&
        hidden.map((a) => (
          <div class="set-row" key={a}>
            <span class="grow">
              <b>{t("records.hidden", agentNameOf(a))}</b>
            </span>
            <Btn kind="secondary" size="sm" label={t("records.show")} about={agentNameOf(a)} onClick={() => show(a)} />
          </div>
        ))}
      {looks &&
        folders.map((p) => (
          <div class="set-row" key={p}>
            <span class="grow">
              <b>{t("records.folder")}</b>
              <small>
                <code>{p}</code>
              </small>
            </span>
            <Btn kind="secondary" size="sm" label={t("records.show")} about={p} onClick={() => showFolder(p)} />
          </div>
        ))}
      <Said k="records" />
    </>
  );
}

/** D1222: 在你交代的事里直接做 / Goes ahead inside what you handed over; a home from before it shows nothing. */
function HandedRow() {
  const s = A.settings;
  if (!s || s.handedGo === undefined) return null;
  const fin = A.standing.some((x) => x.action === "pr_finish"); // D1227: their own reviewed pull requests are merged whatever this says
  return (
    <GRow cls="handed-row" title={t("handed.row")} line={t(fin ? "handed.row.line.finish" : "handed.row.line")}>
      <Switch label={t("handed.row")} on={s.handedGo} onChange={(v) => (A.setSettings({ handedGo: v }), say("trust", t(v ? "said.handed.on" : fin ? "said.handed.off.finish" : "said.handed.off")))} />
    </GRow>
  );
}

/** D965: 按你说过的答 / Answered as you said: the person's own switch, on by default. */
function StandInRow() {
  const s = A.settings;
  if (!s) return null;
  return (
    <GRow cls="standin-row" title={t("standin.row")} line={t("standin.row.line")}>
      <Switch label={t("standin.row")} on={!s.standIn?.off} onChange={(v) => (A.setSettings({ standIn: v ? {} : { off: true } }), say("trust", t(v ? "said.standin.on" : "said.standin.off")))} />
    </GRow>
  );
}

/**
 * D967: 你交给它的 / What you've handed it: each kind of question the stand-in has met, its rung in
 * plain words, its record, and the person's two taps: 以后这类我直接答 (only once its record earned
 * the offer) and 降一级.
 */
function StandInKinds() {
  const s = A.settings;
  if (!s || s.standIn?.off) return null;
  const ks = A.standInKinds;
  return (
    <div class="trust own standin-kinds" id="standin-kinds">
      <b>{t("standin.kinds.title")}</b>
      {!ks.length ? (
        <small>{t("standin.kinds.empty")}</small>
      ) : (
        <ul>
          {ks.map((k) => (
            <li key={k.kind}>
              <span class="grow">
                <span>{k.kind}</span>
                <small>{t(`standin.rung.${k.rung}`)}</small>
                {k.answered > 0 && <small>{t("standin.kinds.answered", String(k.answered), String(k.takenBack))}</small>}
                {k.matched + k.differed > 0 && <small>{t("standin.kinds.matched", String(k.matched + k.differed), String(k.matched))}</small>}
                {k.capped && <small>{t("standin.kinds.capped")}</small>}
                {k.offer && k.examples[0] && <small>{t("standin.kinds.example", k.examples[0].would, k.examples[0].said)}</small>}
                {((k.offer && !k.capped) || k.rung > 0) && (
                  <span class="kind-acts">
                    {k.offer && !k.capped && <Btn kind="secondary" size="sm" label={t(k.rung === 0 ? "standin.kinds.offer.0" : "standin.kinds.offer")} about={k.kind} onClick={() => A.standInMove(k.kind, "up")} />}
                    {k.rung > 0 && <Btn kind="text" size="sm" flush label={t("standin.kinds.down")} about={k.kind} onClick={() => A.standInMove(k.kind, "down")} />}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const ASK_MARK = "M7 4.5h6q3 0 3 3V10q0 3-3 3H9l-3 3.5.2-3.5H7q-3 0-3-3V7.5q0-3 3-3z";

/** One thing the person said, kept, with 收回. "Ask me first" (D1222) carries the ask mark and stands under 先问你. */
function StandingRow({ x }: { x: (typeof A.standing)[number] }) {
  const sep = t("standing.sep");
  return (
    <li>
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <path d={x.action === "ask_first" ? ASK_MARK : "M5 10.5l3.5 3.5L15 6.5"} />
      </svg>
      <span class="grow">
        <span>{t(`standing.${x.action}`)}</span>
        {/* D424: "PRs that ask for your review" is what the title already means; the owners only when bounded. D499: one task's, by its name. */}
        {x.keepId ? <small>{t("standing.where.auto", x.keepTitle ?? x.keepId, (x.orgs ?? []).join(sep))}</small> : x.taskId ? <small>{t("standing.where.task", x.taskTitle ?? x.taskId)}</small> : x.orgs?.length ? <small>{t(x.action === "pr_review" ? "standing.where.orgs" : "standing.where.owners", x.orgs.join(sep))}</small> : null}
        {/* D601: kept by a tap, said as a tap with its day; never as words they didn't say. */}
        {x.by === "tap" ? (
          <small class="tapped">
            <span>{t("standing.tapped", x.text)}</span>
            <span class="when">{day(A.L, x.createdAt)}</span>
          </small>
        ) : (
          <small>{t("standing.said", x.text)}</small>
        )}
      </span>
      <DangerButton quiet label={t("standing.revoke")} about={t(`standing.${x.action}`)} onClick={() => (A.send({ t: "standing_revoke", id: x.id }), say("trust", t(x.action === "ask_first" ? "standing.revoked.ask_first" : "standing.revoked")))} />
    </li>
  );
}

/** D413: 不用问我的 / Without asking, inside 要不要先问: what the person said may go without asking, each with 收回. */
function StandingList() {
  const xs = A.standing.filter((x) => x.action !== "ask_first");
  const nevers = A.nevers;
  if (!xs.length && !nevers.length) return null;
  return (
    <div class="trust own without" id="standing">
      <b>{t("standing.title")}</b>
      <ul>
        {xs.map((x) =>
          x.action === "connection_write" && x.conn ? (
            <WriteGoRow key={x.id} x={x} />
          ) : (
            <StandingRow key={x.id} x={x} />
          ),
        )}
        {nevers.map((n) => (
          <li key={`never:${n.connectionId}:${n.action}`} class="never">
            {/* D774 (#353): Never, the connection's own deny: a drawn "no" in the same quiet ink. */}
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 3.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM5.4 5.4l9.2 9.2" />
            </svg>
            <span class="grow">
              <span>{writeName(n, "never")}</span>
              {n.title && <small>{t("standing.write.where", n.connection)}</small>}
            </span>
            <DangerButton
              quiet
              label={t("standing.revoke")}
              about={writeName(n, "never")}
              onClick={() => (A.send({ t: "connection_never", connectionId: n.connectionId, action: n.action, on: false }), say("trust", t("standing.never.revoked")))}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * D774 (#353): a connection write in the person's words: as its service names it (`title`), else
 * by what Done for you calls it in that connection (改东西, 发消息…). Never by its id.
 */
export function writeName(c: { connection: string; title?: string; kind?: string }, mode: "go" | "never"): string {
  if (c.title) return t(mode === "go" ? "standing.write" : "standing.never", c.title);
  return t(mode === "go" ? "standing.write.any" : `standing.never.${c.kind ?? "write"}`, c.connection);
}

/**
 * D774 (#353): one connection write that goes without asking: the action, where (the connection,
 * one account when bound), whether Done for you can undo it, their words or their tap, and 收回.
 */
function WriteGoRow({ x }: { x: StandingView }) {
  const c = x.conn!;
  const what = writeName(c, "go");
  const kept = unsaidKept(A.L.lang, c); // D1301: its one place, and what the service doesn't say
  return (
    <li>
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M5 10.5l3.5 3.5L15 6.5" />
      </svg>
      <span class="grow">
        <span>{what}</span>
        {/* Where, and whether Done for you can undo it: two facts, one line (each its own element, D291). */}
        <small class="tapped">
          {/* The connection is in the name when the service gives the action none. */}
          {(c.title || c.account) && <span>{c.account ? t("standing.write.account", c.connection, c.account) : t("standing.write.where", c.connection)}</span>}
          {kept && <span>{kept.where}</span>}
          {/* What the service didn't say about undoing is its own line under this one. */}
          {(c.inverse || !kept) && <span class={c.title || c.account || kept ? "when" : undefined}>{t(c.inverse ? "standing.write.undo" : "standing.write.noUndo")}</span>}
        </small>
        {kept && <small>{kept.unsaid}</small>}
        {x.by === "tap" ? (
          <small class="tapped">
            <span>{t("standing.tapped", x.text)}</span>
            <span class="when">{day(A.L, x.createdAt)}</span>
          </small>
        ) : (
          <small>{t("standing.said", x.text)}</small>
        )}
      </span>
      <DangerButton quiet label={t("standing.revoke")} about={what} onClick={() => (A.send({ t: "standing_revoke", id: x.id }), say("trust", t("standing.revoked")))} />
    </li>
  );
}

/** 要不要先问: the rules core keeps, in everyday words (read-only). */
function TrustRows() {
  // D1222: "ask me first", said about one task or everything, is one more thing it asks about.
  const firsts = A.standing.filter((x) => x.action === "ask_first");
  const list = (head: string, prefix: string, cls: string) => (
    <div class={`trust ${cls}${cls === "asks" && firsts.length ? " without" : ""}`}>
      <b>{t(head)}</b>
      <ul>
        {[1, 2, 3, 4].map((i) => (
          <li key={i}>
            {/* D365's drawn marks, both in the quiet ink (Batch B, the review's 先问你 note): a check
                for what it does itself, a speech bubble for what it asks first (a check there read
                as "allowed"). */}
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              {cls === "own" ? <path d="M5 10.5l3.5 3.5L15 6.5" /> : <path d={ASK_MARK} />}
            </svg>
            <span>{t(`${prefix}.${i}`)}</span>
          </li>
        ))}
        {cls === "asks" && firsts.map((x) => <StandingRow key={x.id} x={x} />)}
      </ul>
    </div>
  );
  return (
    <>
      {/* D424: one clause on how a review stops asking, only until one does (the list then shows it). */}
      {!A.standing.length && <p class="g-note">{t("partner.trust.note")}</p>}
      <div class="trust-card-more">
        {list("partner.trust.own", "partner.trust.own", "own")}
        {list("partner.trust.asks", "partner.trust.asks", "asks")}
        <StandingList />
      </div>
      <HandedRow />
      <StandInRow />
      <StandInKinds />
      <Said k="trust" />
    </>
  );
}

/** Settings sweep 2 (D291): 做事的规则's closed line, one rule per line and never joined with 、:
 *  two at most, the second saying how many more when there are three or more. The Mac's rulesFold. */
export function rulesFold(lines: string[]): string {
  if (lines.length <= 2) return lines.join("\n");
  return `${lines[0]}\n${t("loadout.rules.more", lines.length - 1)}`;
}

/** 更多 / More (Batch B): the pane's third tier, the rows that belong to a home with its own AI
 *  agents — the routing rules, 新任务默认, the limit hand-off, what your agents keep, 要不要先问 and
 *  your agents handing work over. One OpenRow each, opening in place. Hidden until an agent is
 *  signed in: a fresh home meets none of it (the review's "Things with no subject"). */
export function MoreTier(p: { peers?: boolean }) {
  const s = A.settings;
  const [open, setOpen] = useState<string[]>([]);
  if (!s) return null;
  // The tier is about the person's own AI agents: nothing to hold until one is signed in.
  if (!readyAgents().length) return null;
  const f = A.S.first;
  const rules = A.rules ?? [];
  // D372: the built-in default per kind of work, in literal words; D510: a picked agent speaks for them.
  const defaults = s.newTasks?.agent ? [] : A.ruleDefaults.filter((d) => d.work !== "errand" || !rules.some((r) => r.kinds?.includes("errand")));
  const nameOf = (d: { harness: string; model?: string }) => (d.model ? t("who.name", harnessName(d.harness), modelName(d.model)) : harnessName(d.harness));
  const defaultLines = defaults.map((d) => (d.work === "errand" ? t("loadout.default.errand", nameOf(d)) : t("loadout.default.rest", nameOf(d))));
  const ruleLines = rules.map((r) => ruleWords(r.text));
  const rulesLine = rulesFold(defaultLines.length ? defaultLines : ruleLines);
  const ready = (A.agents ?? []).filter((h) => h.installed && h.loggedIn).length;
  // The settings sweep: every row of 更多 says where it stands while closed (the Mac's moreGroup).
  const trustLine = t("partner.trust.state") + ((n) => (n ? "\n" + t("partner.trust.state.waived", n) : ""))(A.standing.filter((x) => x.action !== "ask_first").length);
  const recordsLine = f && f.looks !== false && !(f.outsideHidden ?? []).length && !(f.outsideFolders ?? []).length ? t("records.past.note") : "";
  // Like the Mac's `a.open` map: more than one row can be open (the rules and the trust lists
  // are read together), and a tap on one never closes another.
  const isOpen = (k: string) => open.includes(k);
  const toggle = (k: string) => setOpen(isOpen(k) ? open.filter((x) => x !== k) : [...open, k]);
  // Settings sweep 2: one order on both clients (the Mac's moreGroup): the three rows about which
  // agent does the work, in the order a task meets them (the rules, a new task's default, a limit
  // running out), then what the agents keep, then what is asked first.
  return (
    <section class="set more-tier">
      <h3>{t("partner.more")}</h3>
      <Group label={t("partner.more")}>
        {/* Batch B: rows with nothing to draw carry no tile (D501, D582: the words on the text edge). */}
        <OpenRow tile={undefined} end title={t("loadout.rules.title")} line={rulesLine} open={isOpen("rules")} onClick={() => toggle("rules")} />
        {isOpen("rules") && (
          <div class="g-block">
            <RulesRows />
          </div>
        )}
        <OpenRow tile={undefined} end title={t("newtasks.title")} line={newTasksState()} open={isOpen("newtasks")} onClick={() => toggle("newtasks")} />
        {isOpen("newtasks") && (
          <div class="g-block">
            <NewTasksSection />
          </div>
        )}
        <OpenRow tile={undefined} end title={t("handoff.title")} line={ready === 1 ? t("handoff.one") : t(s.limitHandoff ? "handoff.row" : "handoff.state.off")} open={isOpen("handoff")} onClick={() => toggle("handoff")} />
        {isOpen("handoff") && (
          <div class="g-block">
            <HandoffRows />
          </div>
        )}
        {/* D1022: 小判断交给 / Quick calls go to: which model reads the small calls (whom a DM is for, an @ for
            an Auto, a thread's yes), wherever they are made (a chat app linked, or several partners). */}
        {A.settings?.decide?.offered && (
          <>
            <OpenRow tile={undefined} end title={t("decide.row")} line={decideState()} open={isOpen("decide")} onClick={() => toggle("decide")} />
            {isOpen("decide") && (
              <div class="g-block">
                <DecideRows />
              </div>
            )}
          </>
        )}
        <OpenRow tile={undefined} end title={t("records.title")} line={recordsLine} open={isOpen("records")} onClick={() => toggle("records")} />
        {isOpen("records") && (
          <div class="g-block">
            <RecordsRows />
          </div>
        )}
        <OpenRow tile={undefined} end title={t("partner.trust.title")} line={trustLine} open={isOpen("trust")} onClick={() => toggle("trust")} />
        {isOpen("trust") && (
          <div class="g-block">
            <TrustRows />
          </div>
        )}
        {/* D846: 夜里可以替你问同事的伙伴 / At night, ask colleagues' partners for you: one switch, off by
            default; questions only, never asks to act (the Mac's more-nightasks). */}
        {colleaguesShown() && <NightAsksRow />}
        {/* D332: the quiet way to 和你的其他 agent 通信, when someone has agents of their own and
            the tab isn't already in the rail (as the Mac's moreGroup checks its tabs). */}
        {p.peers !== false && (
          <div class="set-row peers-more">
            <small class="grow">{t("peers.invite")}</small>
            <Btn kind="text" size="sm" chev label={t("peers.invite.go")} onClick={() => ((A.peersAsked = true), (A.sheet = { kind: "settings", page: "peers" }), A.changed())} />
          </div>
        )}
      </Group>
    </section>
  );
}

/** D1087 (#782): near the cap (5 or fewer left), where a new rule is added, said quietly; "" otherwise. */
export function rulesNear(n: number, max: number): string {
  return max > 0 && n >= max - 5 ? t("loadout.rules.near", n, max) : "";
}

/** D1086 (#782): what Ducter noticed about a rule, quietly on its own row ("" none); removing it is the person's tap. */
export function ruleTidy(r: RuleView): string {
  return r.tidy === "gone" ? t("rule.tidy.gone", r.device ?? "") : r.tidy === "same" ? t("rule.tidy.same") : "";
}

/** D1071 (#781): what a routing or placement rule really covers: its kinds of work, the words a task
 *  must mention and the computer it names, in one plain sentence. A notice rule has none (""). */
export function ruleCovers(r: RuleView): string {
  if (!r.harness && !r.where) return "";
  const parts: string[] = [];
  if (r.kinds?.length) parts.push(t("rule.covers.kinds", r.kinds.map((k) => t(`rule.kind.${k}`)).join(t("rule.covers.sep"))));
  if (r.match.length) parts.push(t("rule.covers.words", r.match.map((w) => t("rule.covers.word", w)).join(t("rule.covers.wsep"))));
  const line = t(r.never ? "rule.covers.never" : "rule.covers", parts.join(t("rule.covers.and")) || t("rule.covers.all"));
  return r.device ? line + t("rule.covers.on", r.device) : line;
}
