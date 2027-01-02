// D363: one AI agent on a device, as a row: its coin and name, where it stands, and the one thing
// to do (安装, 登录, 再试一次), with its sign-in opening in place under it (Codex's link and code,
// Claude's link and the code to paste back, pi's line for that computer's terminal). The device
// card and the lend sheet use the same row.
import type { DeviceHarness, DeviceView } from "@ducter/protocol";
import { useEffect, useState } from "preact/hooks";
import { A } from "./app.ts";
import { Btn, LinkBtn, StepNumber } from "./controls.tsx";
import { AliveLine } from "./alive.tsx";
import { Coin } from "./coin.tsx";
import { harnessName } from "./format.ts";
import { CopyLine } from "./lend.tsx";
const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
import { agentRowLook, failedDetailWords, grokInstallLine, troubleWords } from "./agent-setup-view.ts";
import { HARNESSES, isHarnessId } from "@ducter/protocol";

/** D416: an agent Ducter can sign out with its own sign-out (Antigravity). */
export const canSignOut = (h: string) => isHarnessId(h) && !!HARNESSES[h].signOut;

/** A sign-in link as one short line (Claude's runs to 400 characters; Open link opens the whole). */
export function shortUrl(url: string): string {
  const s = url.replace(/^https:\/\//, "");
  return s.length > 44 ? `${s.slice(0, 43)}…` : s;
}

function copy(text: string) {
  void navigator.clipboard?.writeText(text).catch(() => {});
}

/** The sign-in, in place: what to open, the code, the paste box; each ending in one line. */
export function LoginPanel({ dv, h }: { dv: DeviceView; h: DeviceHarness }) {
  const l = h.login;
  const [code, setCode] = useState("");
  if (!l) return null;
  const again = <Btn kind="secondary" size="sm" label={t("ag.retry")} about={harnessName(h.harness)} onClick={() => A.agentSetup(dv.id, "login", { harness: h.harness, ...slotOf(h) })} />;
  if (l.state === "terminal") return <div class="ag-login"><p>{t(terminalKey(h.harness), dv.name)}</p></div>;
  const stop = (
    <div class="ag-acts">
      <Btn kind="text" size="sm" label={t("ag.login.cancel")} about={harnessName(h.harness)} onClick={() => A.agentSetup(dv.id, "cancel", { harness: h.harness, ...slotOf(h) })} />
    </div>
  );
  if (l.state === "starting") return <div class="ag-login"><LiveLine harness={h.harness} text={t("ag.login.starting")} checking />{stop}</div>;
  if (l.state === "done") return <div class="ag-login"><p class="ok">{t("ag.login.done")}</p></div>;
  // D416: its own sign-out, running or refused.
  if (l.state === "signing_out") return <div class="ag-login"><p class="soft">{t("ag.signout.running")}</p></div>;
  if (l.reason === "signout_failed")
    return (
      <div class="ag-login">
        <p class="warn">{t("ag.signout.failed")}</p>
        <Btn kind="text" size="sm" label={t("ag.signout.ok")} onClick={() => A.agentSetup(dv.id, "cancel", { harness: h.harness, ...slotOf(h) })} />
      </div>
    );
  if (l.state === "failed" || l.state === "expired")
    return (
      <div class="ag-login">
        <p class="warn" role="alert">{t(loginTrouble(l), harnessName(h.harness), l.command ?? "")}</p>
        {again}
      </div>
    );
  if (l.key) return <KeyLogin dv={dv} h={h} code={code} setCode={setCode} />;
  // D518: two steps the person can see (open the link; the code, pasted back or entered there),
  // then one live line that moves while it waits and says when it stops by itself.
  const s = loginSteps(h.harness);
  const checking = l.state === "checking";
  const send = () => {
    if (!code.trim() || checking) return;
    A.agentSetup(dv.id, "code", { harness: h.harness, code, ...slotOf(h) });
  };
  return (
    <div class="ag-login">
      <ol class="ag-steps">
        <li>
          <StepNumber n={1} />
          <div class="ag-step">
            <p>{t(s.open)}</p>
            {l.url && <p class="ag-link">{shortUrl(l.url)}</p>}
            {l.url && (
              <div class="ag-acts">
                <LinkBtn kind="secondary" size="sm" href={l.url} label={t("ag.login.open")} />
              </div>
            )}
          </div>
        </li>
        {(l.code || l.paste) && (
        <li>
          <StepNumber n={2} />
          <div class="ag-step">
            <p>{t(s.code)}</p>
            {l.code && (
              <div class="ag-code">
                <code>{l.code}</code>
                <Btn kind="secondary" size="sm" label={t("ag.login.copy")} onClick={() => copy(l.code!)} />
              </div>
            )}
            {l.paste && !checking && (
              <form
                class="ag-paste"
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
              >
                <input class="dev-input" value={code} disabled={checking} placeholder={t("ag.login.paste")} aria-label={t("ag.login.paste")} autocomplete="off" spellcheck={false} onInput={(e) => setCode((e.target as HTMLInputElement).value)} />
                <Btn kind="primary" size="sm" label={t("ag.login.send")} about={harnessName(h.harness)} disabled={!code.trim() || checking} onClick={send} />
              </form>
            )}
            {l.reason === "wrong_code" && !checking && (
              <p class="warn" role="alert">
                {t("ag.login.wrong_code")}
              </p>
            )}
          </div>
        </li>
        )}
      </ol>
      <LiveLine harness={h.harness} text={checking ? t("ag.login.confirming", harnessName(h.harness)) : t(l.paste ? "ag.login.wait.paste" : h.harness === "cursor" ? "ag.login.wait.cursor" : h.harness === "grok" ? "ag.login.wait.grok" : "ag.login.wait.self")} checking={checking} left={checking ? undefined : l.until} />
      {stop}
    </div>
  );
}

/** D518: which words a failed or stopped sign-in says. */
export function loginTrouble(l: { state: string; reason?: string; command?: string }): string {
  if (l.state === "expired") return "ag.login.expired";
  if (l.reason === "device_off" || l.reason === "wrong_code" || l.reason === "not_seen" || l.reason === "slow" || l.reason === "no_answer") return `ag.login.${l.reason}`;
  // D523: its sign-in ended well but its own check got no answer from its service (agy's needs Google).
  if (l.reason === "offline") return "ag.login.unreachable";
  if (l.reason === "no_link" && l.command) return "ag.login.no_link"; // D1313
  return "ag.login.failed";
}

/** D518: each agent's two steps, in its own words. */
export function loginSteps(harness: string): { open: string; code: string } {
  const k = harness === "codex" ? "codex" : harness === "antigravity" ? "agy" : harness === "kimi" ? "kimi" : harness === "cursor" ? "cursor" : harness === "grok" ? "grok" : "claude";
  return { open: `ag.login.${k}.1`, code: `ag.login.${k}.2` };
}

/** D600: the line a terminal-only sign-in says on that computer (pi, Devin, OpenCode, Cursor). */
export function terminalKey(harness: string): string {
  return harness === "devin" ? "ag.login.devin" : harness === "opencode" ? "ag.login.opencode" : harness === "dim" ? "ag.login.dim" : harness === "bub" ? "ag.login.bub" : "ag.login.pi";
}

/** D600: what the card says where an agent isn't there yet and Ducter can't install it (its own installer). */
export function manualWhereKey(harness: string): string | undefined {
  return harness === "cursor" ? "ag.cursor.where" : harness === "devin" ? "ag.devin.where" : harness === "kimi" ? "ag.kimi.where" : harness === "dim" ? "ag.dim.where" : harness === "bub" ? "ag.bub.where" : harness === "grok" ? "ag.grok.where" : undefined;
}

/** D600: the terms line said before the person signs in with their own account or key. */
export function termsKey(harness: string): string | undefined {
  return harness === "antigravity" ? "ag.agy.terms" : harness === "cursor" ? "ag.cursor.terms" : harness === "devin" ? "ag.devin.terms" : harness === "kimi" ? "ag.kimi.terms" : harness === "opencode" ? "ag.opencode.terms" : undefined;
}

/** D518: minutes left until `until`, rounded up, never below 1. */
export function minutesLeft(until: number, now: number): number {
  return Math.max(1, Math.ceil((until - now) / 60_000));
}

/**
 * D518: the sign-in's live line, the shared alive line every wait uses: the agent's coin as its
 * figure (glancing while it waits for the person, turning it over while Ducter checks), what it
 * waits for in words, and how long it still waits under them.
 */
function LiveLine({ harness, text, checking, left }: { harness: string; text: string; checking?: boolean; left?: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!left) return;
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, [left]);
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <AliveLine
      class="ag-live"
      size={24}
      motion={still ? "still" : checking ? "think" : "glance"}
      words={text}
      sub={left ? t("ag.login.left", minutesLeft(left, Date.now())) : undefined}
      figure={<Coin harness={harness} size={24} />}
    />
  );
}

/**
 * D371: DeepSeek Harness's sign-in in place: its app opened on that Mac (when it has one), and a
 * DeepSeek API key to paste, kept only on that computer. Turns ready by itself either way.
 */
function KeyLogin({ dv, h, code, setCode }: { dv: DeviceView; h: DeviceHarness; code: string; setCode: (v: string) => void }) {
  const l = h.login!;
  const checking = l.state === "checking";
  const send = () => {
    if (!code.trim() || checking) return;
    A.agentSetup(dv.id, "code", { harness: h.harness, code, ...slotOf(h) });
    setCode("");
  };
  const why = l.reason === "wrong_key" ? t("ag.login.wrong_key") : l.reason === "no_balance" ? t("ag.login.no_balance") : l.reason === "offline" ? t("ag.login.offline", dv.name) : l.reason === "failed" ? t("ag.login.failed") : "";
  return (
    <div class="ag-login">
      {l.app && <p>{t("ag.dsh.app", dv.name)}</p>}
      <p>{t(l.app ? "ag.dsh.key.or" : "ag.dsh.key", dv.name)}</p>
      <form
        class="ag-paste"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input class="dev-input" type="password" autocomplete="off" spellcheck={false} value={code} placeholder="sk-…" aria-label={t("ag.dsh.field")} onInput={(e) => setCode((e.target as HTMLInputElement).value)} />
        <Btn kind="primary" size="sm" label={checking ? t("ag.login.checking") : t("ag.dsh.check")} about={harnessName(h.harness)} disabled={!code.trim() || checking} onClick={send} />
      </form>
      {why && !checking && <p class="warn" role="alert">{why}</p>}
      <div class="ag-acts">
        {l.url && <Btn kind="secondary" size="sm" label={t("ag.dsh.get")} onClick={() => window.open(l.url, "_blank", "noopener")} />}
        <Btn kind="text" size="sm" label={t("ag.login.cancel")} onClick={() => A.agentSetup(dv.id, "cancel", { harness: h.harness, ...slotOf(h) })} />
      </div>
    </div>
  );
}

/** The line under a failed install, in this language (failedDetailWords). */
function failedDetail(dv: DeviceView, h: DeviceHarness): string | undefined {
  const w = failedDetailWords(h.setup, dv.name);
  return w && ("text" in w ? w.text : t(w.key, ...w.args));
}

/** One agent's row. `pick`: the lend sheet's checkbox instead of 安装 (before anything was asked). */
/** D820 (where.md §21): an agent's other account here is named by its slot in every ask. */
export const slotOf = (h: Pick<DeviceHarness, "slot">): { slot?: number } => (h.slot ? { slot: h.slot } : {});

/** An account's own name on its row: who it is when the agent says, else 另一个 {agent} 账号. */
export const accountName = (h: Pick<DeviceHarness, "harness" | "slot" | "who">): string => (h.slot ? h.who || t("ag.account.other", harnessName(h.harness)) : harnessName(h.harness));

export function AgentRow({ dv, h, pick, quiet, hint }: { dv: DeviceView; h: DeviceHarness; pick?: { checked: boolean; onChange: (v: boolean) => void }; /** D1211: not the one to do first: its 登录 is the secondary clay. */ quiet?: boolean; /** Why this one first, in place of its word until it is signed in. */ hint?: { signin: string; install: string } }) {
  const look = agentRowLook(h);
  const name = accountName(h);
  const awake = dv.state === "awake";
  // D416: partly there (too old, broken, only the app): said as what it is, its button as what it does.
  const tr = look === "install" || look === "missing" ? troubleWords(h) : undefined;
  const turning = look === "installing"; // a sign-in moves in its own alive line below (D518)
  const word =
    look === "ready" ? t(h.login?.state === "done" ? "ag.login.done" : "ag.ready")
    : look === "login" && (h.login?.state === "waiting" || h.login?.state === "starting" || h.login?.state === "checking") ? t("ag.signing_in")
    : look === "signin" || look === "login" ? t("ag.signed_out")
    : look === "installing" ? (h.setup?.pct ? `${t("ag.installing")} ${h.setup.pct}%` : t("ag.installing"))
    : look === "queued" ? t("ag.queued")
    : look === "failed" ? t(`ag.failed.${h.setup?.reason ?? "failed"}`, dv.name)
    : look === "cant" ? (h.trouble?.kind === "node_old" ? t("ag.trouble.node_old") : t("ag.trouble.root"))
    : look === "coming" ? t("ag.coming")
    : tr ? t(tr.word, ...tr.args)
    : t("ag.missing");
  const installLabel = tr?.button === "update" ? t("ag.update") : tr?.button === "reinstall" ? t("ag.reinstall") : t("ag.install");
  return (
    <div class={`ag-row ${look}`}>
      <div class="ag-head">
        <span class={`ag-coin${turning ? " busy" : ""}`}>
          <Coin harness={h.harness} size={36} off={look !== "ready"} />
          {turning && <i class="cring" aria-hidden="true" />}
        </span>
        <span class="ag-t">
          <b>{harnessName(h.harness)}</b>
          {/* D820: whose account this row is, on a line of its own. */}
          {!!h.slot && <small>{name}</small>}
          <small class={look === "failed" ? "warn" : look === "ready" ? "ok" : ""}>{hint && (look === "signin" || look === "install") ? hint[look] : word}</small>
        </span>
        {pick && look === "install" ? (
          <input type="checkbox" class="ag-pick" checked={pick.checked} aria-label={name} onChange={(e) => pick.onChange((e.target as HTMLInputElement).checked)} />
        ) : look === "install" ? (
          <Btn kind={hint ? "primary" : "secondary"} size="sm" label={installLabel} about={name} disabled={!awake} onClick={() => A.agentSetup(dv.id, "install", { harnesses: [h.harness] })} />
        ) : look === "failed" ? (
          <Btn kind="secondary" size="sm" label={t("ag.retry")} about={name} disabled={!awake} onClick={() => A.agentSetup(dv.id, "install", { harnesses: [h.harness] })} />
        ) : look === "cant" && h.trouble?.kind === "node_old" ? (
          <Btn
            kind="secondary"
            size="sm"
            label={t(h.trouble.via === "system" ? "ag.node.install" : "ag.node.update")}
            about={name}
            disabled={!awake}
            onClick={() => A.agentSetup(dv.id, "install", { harnesses: [h.harness] })}
          />
        ) : look === "signin" ? (
          <Btn kind={quiet ? "secondary" : "primary"} size="sm" label={t("ag.signin")} about={name} disabled={!awake} onClick={() => A.agentSetup(dv.id, "login", { harness: h.harness, ...slotOf(h) })} />
        ) : h.slot && look === "ready" ? (
          // D820: another account goes as it came: its folder, with its sign-in, is forgotten.
          <Btn kind="text" size="sm" label={t("ag.account.remove")} about={name} disabled={!awake} onClick={() => A.agentSetup(dv.id, "logout", { harness: h.harness, ...slotOf(h) })} />
        ) : look === "ready" && canSignOut(h.harness) ? (
          <Btn kind="text" size="sm" label={t("ag.signout")} about={name} disabled={!awake} onClick={() => A.agentSetup(dv.id, "logout", { harness: h.harness, ...slotOf(h) })} />
        ) : null}
      </div>
      {look === "failed" && failedDetail(dv, h) && <div class="ag-detail">{failedDetail(dv, h)}</div>}
      {/* D549: why it won't run there, and what fixes it, in plain words; no button pretends otherwise. */}
      {look === "cant" &&
        (h.trouble?.kind === "node_old" ? (
          <div class="ag-detail">{h.trouble.via === "system" ? t("ag.node_old.why.system", h.trouble.need, h.trouble.have) : t("ag.node_old.why.ducter", h.trouble.have, h.trouble.need)}</div>
        ) : (
          <div class="ag-detail">{t("ag.trouble.root.why", name)}</div>
        ))}
      {/* D625: an older home can't run it yet; the row's word says so, with no button. */}
      {/* D371: its command line is big; say so before the tap. */}
      {(look === "install" || look === "queued") && h.harness === "deepseek-harness" && <div class="ag-detail">{t("ag.dsh.size")}</div>}
      {/* D416: where agy goes (its own installer's place, not Ducter's folder), before the tap. */}
      {(look === "install" || look === "queued") && h.harness === "antigravity" && tr?.button !== "update" && <div class="ag-detail">{t("ag.agy.size")}</div>}
      {/* D600: OpenCode's own installer line vs Ducter's folder. */}
      {(look === "install" || look === "queued") && h.harness === "opencode" && <div class="ag-detail">{t("ag.opencode.where")}</div>}
      {/* D630: Cursor's SDK goes in Ducter's own folder; no command line is involved. */}
      {(look === "install" || look === "queued") && h.harness === "cursor" && <div class="ag-detail">{t("ag.cursor.where")}</div>}
      {/* D600: where an agent Ducter doesn't install comes from, and the terms before its sign-in. */}
      {(look === "missing" || (h.harness !== "grok" && (look === "signin" || (look === "login" && h.login?.state !== "done")))) && manualWhereKey(h.harness) && <div class="ag-detail">{t(manualWhereKey(h.harness)!)}</div>}
      {/* D1299: the line for this kind of computer, whole, with its own Copy. */}
      {look === "missing" && h.harness === "grok" && <CopyLine text={grokInstallLine(dv.platform)} kind="line" />}
      {(look === "signin" || (look === "login" && h.login?.state !== "done")) && termsKey(h.harness) && <div class="ag-detail">{t(termsKey(h.harness)!)}</div>}
      {look === "login" && <LoginPanel dv={dv} h={h} />}
    </div>
  );
}

/** A device couldn't take the ask: away, or its Ducter is too old for it. */
export function SetupAnswer({ dv }: { dv: DeviceView }) {
  const a = A.setupAnswer;
  if (!a || a.device !== dv.id) return null;
  return <div class="ag-answer warn">{t(a.reason === "away" ? "ag.away" : "ag.old", dv.name)}</div>;
}
