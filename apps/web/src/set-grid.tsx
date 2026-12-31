// D289: D273's settings grid as pieces, for the groups that are one thing each (a source, a calling
// connection, calls from your own number; the chat apps' `chat-*` rows, D283). Two edges only: the
// group's and the text edge; one row anatomy: an optional 40 tile, the title, one muted line, the
// control at the right edge. A group's last line holds its quiet note and its quiet actions; a
// destructive action is quiet until hovered and asks in place (GConfirm). The Mac's settings_rows.go.
// Layout only: every control is a shared one (controls.tsx).
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Btn, Chev, DangerButton, RowAct } from "./controls.tsx";
import { A } from "./app.ts";
import { keepClauses, spoken } from "./format.ts";

/** A version in a line (0.7.37), with keepClauses' word joiners around its dots or not. */
const VERSION = /\d+(?:\u2060?\.\u2060?\d+)+/g;

/** Settings sweep 2: a row's line as keepClauses keeps it, each version in it one unbreakable piece.
 *  Under keep-all WebKit breaks 0.7.37 after 0. whatever joins it; Chrome never does. */
export function Kept({ s }: { s: string }) {
  const k = keepClauses(s);
  const out: ComponentChildren[] = [];
  let at = 0;
  for (const m of k.matchAll(VERSION)) {
    if (m.index! > at) out.push(k.slice(at, m.index));
    out.push(
      <span class="nobr" key={m.index}>
        {m[0]}
      </span>,
    );
    at = m.index! + m[0].length;
  }
  if (!out.length) return <>{k}</>;
  if (at < k.length) out.push(k.slice(at));
  return <>{out}</>;
}

/** D432: a pane still being read: the shape of its first group, quietly breathing, and the word in it, so
 *  the page never jumps from a bare line to its cards. Same on the Mac (`paneWait`). */
export function Waiting(p: { text: string }) {
  return (
    <section class="set-card g-group set-wait" aria-busy="true">
      <div class="chat-row tiled">
        <span class="g-tile wait-tile" aria-hidden="true" />
        <span class="grow">
          <small role="status">{p.text}</small>
        </span>
      </div>
    </section>
  );
}

/** One raised group whose first row is the thing itself. */
export function Group(p: { label: string; id?: string; class?: string; children: ComponentChildren }) {
  return (
    <section id={p.id} class={`set-card chat-app g-group${p.class ? ` ${p.class}` : ""}`} aria-label={p.label}>
      {p.children}
    </section>
  );
}

/** A group's first row: its tile, its name, one line of how it stands in that state's ink. */
export function GHead(p: { tile: ComponentChildren; name: string; line?: string; tone?: "done" | "ink" | "bad"; children?: ComponentChildren }) {
  return (
    <div class="chat-head">
      {p.tile}
      <span class="grow">
        <b>{p.name}</b>
        {p.line && <small class={p.tone ? `tone-${p.tone}` : undefined}>{p.line}</small>}
      </span>
      {p.children}
    </div>
  );
}

/** A row: the tile column (a tile, or empty so the words keep the text edge), title, one line (in the failed
 *  ink with tone "bad", D731; the Mac's `tileRowTone`), control. */
/** cls "one-line" (D372): a short quiet action stays beside the words on a phone (a rule's 删除). */
export function GRow(p: { tile?: ComponentChildren; title?: string; line?: string; /** The whole of a shortened line (a folder's full path), on hover. */ lineTitle?: string; /** A line that must stay one line (a shortened path). */ lineCls?: string; /** Settings P3: a one-line line's kept end (a path's last folder); the line before it folds with … only when the row is too narrow. */ lineTail?: string; tone?: "bad"; cls?: string; children?: ComponentChildren }) {
  const lineCls = [p.tone ? `tone-${p.tone}` : "", p.lineCls ?? "", p.lineTail ? "split" : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div class={`chat-row${p.tile ? " tiled" : ""}${p.cls ? ` ${p.cls}` : ""}`}>
      {p.tile}
      <span class="grow">
        {/* D879: a title is kept as its line is (Kept: keepClauses, a version whole): 「Nowledge Mem 里」 never left 「里」 alone at 390. */}
        {p.title && <b><Kept s={p.title} /></b>}
        {p.line &&
          (p.lineTail ? (
            <small class={lineCls} title={p.lineTitle}>
              <span class="split-head">{p.line}</span>
              <span class="split-tail">{p.lineTail}</span>
            </small>
          ) : (
            <small class={lineCls} title={p.lineTitle}><Kept s={p.line} /></small>
          ))}
      </span>
      {p.children}
    </div>
  );
}

/** D1212: a row that goes on to its own page or next step: the whole row one press, its tile, its title, its line (or
 *  a few short facts), the chevron. Several stand in one group. */
export function OnwardRow(p: { tile: ComponentChildren; title: string; line?: string; facts?: string[]; bad?: boolean; onClick: () => void }) {
  return (
    <div class="mv-row">
      <RowAct label={spoken(A.L, p.title, p.line, ...(p.facts ?? []))} onClick={p.onClick}>
        {p.tile}
        <span class="grow">
          <b>
            <Kept s={p.title} />
          </b>
          {p.line && (
            <small>
              <Kept s={p.line} />
            </small>
          )}
          {!!p.facts?.length && (
            <span class={`mv-facts${p.bad ? " tone-bad" : ""}`}>
              {p.facts.map((x) => (
                <small key={x}>
                  <Kept s={x} />
                </small>
              ))}
            </span>
          )}
        </span>
        <Chev />
      </RowAct>
    </div>
  );
}

/** A block on the text column: what a row opened, a list. */
export function GBlock(p: { children: ComponentChildren }) {
  return <div class="g-block">{p.children}</div>;
}

/** A group's last line: its one quiet note, its quiet actions at the right edge. */
export function GFoot(p: { note?: string; children?: ComponentChildren }) {
  return (
    <div class="chat-foot">
      {/* D583: kept as a row's line is (keepClauses): a lone 「，」 stood on a line of its own at 390.
          D870: a note narrower than the phone's 12rem words column (刚刚读过) keeps its action
          beside it; reserving the whole column dropped 重新读一遍 to a line of its own under it. */}
      {p.note && <small class={`grow${shortNote(p.note) ? " short" : ""}`}><Kept s={p.note} /></small>}
      {p.children && <span class="g-acts">{p.children}</span>}
    </div>
  );
}

/** A note under about 160 wide at the phone's type (ten Chinese characters, or twenty Latin ones):
 *  shorter than the 12rem words column a row keeps before its control may stay beside it (D618). */
export function shortNote(s: string): boolean {
  let w = 0;
  for (const ch of s) w += /[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]/.test(ch) ? 2 : 1;
  return w <= 20;
}

/** A destructive action asking in place, as the group's last line. */
/** `title` (D1212): what is being asked about, kept above the question when it takes a titled row's place. */
export function GConfirm(p: { title?: string; ask: string; /** D1212: what a yes could cost, in a paragraph of its own. */ strong?: string; /** D1212: a second line under the question, for whoever needs more than it. */ more?: string; keep: string; go: string; about?: string; onKeep: () => void; onGo: () => void }) {
  return (
    <div class="chat-foot g-confirm" role="group">
      {p.title ? (
        <span class="grow">
          <b>{p.title}</b>
          <small>
            <Kept s={p.ask} />
          </small>
          {p.strong && (
            <small class="strong">
              <Kept s={p.strong} />
            </small>
          )}
          {p.more && (
            <small>
              <Kept s={p.more} />
            </small>
          )}
        </span>
      ) : (
        <small class="grow">{p.ask}</small>
      )}
      <span class="g-acts">
        <Btn kind="text" size="sm" label={p.keep} about={p.about} onClick={p.onKeep} />
        <DangerButton label={p.go} about={p.about} onClick={p.onGo} />
      </span>
    </div>
  );
}

/** A tile: clay art fitted in the 40 column, or a drawn mark on a small white clay tile. */
/** enter (D556): a tile that arrives with a pick comes in, opening its column, the words moving over with it. */
export function Tile(p: { art?: string; faded?: boolean; mark?: boolean; enter?: boolean; children?: ComponentChildren }) {
  return (
    <span class={`g-tile${p.mark ? " mark" : ""}${p.faded ? " faded" : ""}${p.enter ? " enter" : ""}`} aria-hidden="true">
      {p.art ? <img src={p.art} alt="" /> : p.children}
    </span>
  );
}

/** A short state word set apart at a row's right edge (即将推出 / Coming soon). */
export function Tag(p: { text: string }) {
  return <span class="g-tag">{p.text}</span>;
}

/** A section's header on the text edge. */
export function SecHead(p: { title: string }) {
  return <h3 class="g-sec">{p.title}</h3>;
}

// ---------- D296: the partner's one word after a change ----------

const SAID_MS = 4000;
const saidWords = new Map<string, { text: string; at: number; face?: SaidFace }>();
/** D565: the partner itself speaking after a change to it: its figure (a frame and its clay) in place of the pebble. */
export type SaidFace = { src: string; look?: string };
const saidListeners = new Set<() => void>();

/** Keep the partner's word for a change you made, for <Said> to show. The Mac's `say`. */
export function say(key: string, text: string, replaces?: string, face?: SaidFace) {
  // One line per place: a newer word under another row of the same group replaces it.
  if (replaces) for (const k of [...saidWords.keys()]) if (k.startsWith(replaces)) saidWords.delete(k);
  saidWords.set(key, { text, at: Date.now(), ...(face ? { face } : {}) });
  for (const f of saidListeners) f();
}

/** The word kept for a key, as the home's answer left it (the view's and the tests' read). */
export function saidNow(key: string): string | undefined {
  return saidWords.get(key)?.text;
}

/** Drop every said word (a test's clean page, or a socket that starts over). */
export function saidClear() {
  saidWords.clear();
  for (const f of saidListeners) f();
}
/** The partner's word kept at `key`, if any: what Said draws (tests read it; the page never does). */
export const saidFor = (key: string): string | undefined => saidWords.get(key)?.text;

/**
 * The partner's one word after a change (D296): a small clay pebble pops in on the done ink, then the
 * line in its voice, on the text edge; it settles away by itself. Never a toast, never what a switch
 * already shows. The Mac's `saidLine`.
 */
export function Said(p: { k: string; in?: boolean }) {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    saidListeners.add(f);
    return () => void saidListeners.delete(f);
  }, []);
  const w = saidWords.get(p.k);
  const left = w ? SAID_MS - (Date.now() - w.at) : 0;
  useEffect(() => {
    if (left <= 0) return;
    const h = setTimeout(() => bump((n) => n + 1), left);
    return () => clearTimeout(h);
  }, [w?.at]);
  if (!w || left <= 0) return null;
  return (
    <div class={p.in ? "said said-line in" : "said said-line"} role="status" key={w.at}>
      {w.face ? (
        <span class="stone said-face" data-look={w.face.look} aria-hidden="true">
          <img src={w.face.src} alt="" draggable={false} />
        </span>
      ) : (
        <span class="said-dot" aria-hidden="true" />
      )}
      <span>{w.text}</span>
    </div>
  );
}

/** One numbered step on the tile column: its sentence, then what it needs. Shared by Chat apps and
 *  从 1Password 用 / Use from 1Password (D1156); the Mac's `chatStep`. */
export function Step(p: { n: number; text: string; children?: ComponentChildren }) {
  return (
    <li class="chat-step">
      <span class="chat-mark" aria-hidden="true">
        {p.n}
      </span>
      <div class="grow">
        <p>{p.text}</p>
        {p.children}
      </div>
    </li>
  );
}

/** A field inside a settings group (a chat app's token, a TypeSafe key): its label over it, a password
 *  input unless `secret` is false. Shared by Chat apps and Partner › More (D1022). */
export function GField(p: { id: string; label: string; value: string; placeholder: string; onInput: (v: string) => void; wrong?: boolean; secret?: boolean; /** D1211: a code of capitals: the phone's keyboard comes up in them. */ code?: boolean; /** What is wrong with it, under it in the failed ink; else its one quiet note. */ err?: string; note?: string }) {
  const said = p.err ?? p.note;
  return (
    <label class="acct-field chat-field" for={p.id}>
      <span>{p.label}</span>
      <input id={p.id} class={p.wrong ? "wrong" : undefined} type={p.secret === false ? "text" : "password"} autocomplete="off" spellcheck={false} placeholder={p.placeholder} value={p.value} autocapitalize={p.code ? "characters" : "off"} aria-invalid={p.wrong || undefined} aria-describedby={said ? `${p.id}-said` : undefined} onInput={(e) => p.onInput((e.target as HTMLInputElement).value)} />
      {said && (
        <small id={`${p.id}-said`} class={p.err ? "af-field-err" : "field-note"} role={p.err ? "alert" : undefined}>
          <Kept s={said} />
        </small>
      )}
    </label>
  );
}
