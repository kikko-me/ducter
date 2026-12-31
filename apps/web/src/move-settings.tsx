// D1211: 搬到另一台电脑 / Move to another computer, in Settings › 你的设备 / Your devices (the Mac's 在哪儿运行 /
// Where it runs): one row there, then two short pages: what comes along and what doesn't, as a letter, and
// where the new computer is. A Ducter nobody has spoken to yet has the row back to its first two choices.
import { useEffect } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { A } from "./app.ts";
import { BackRow, Btn, Fold, LinkBtn } from "./controls.tsx";
import { harnessName } from "./format.ts";
import { goTo, MV, oldName, say, theMove, whyWords } from "./move.tsx";
import { GField, OnwardRow, Group, Kept, Step, Tile } from "./set-grid.tsx";
import { Avatar } from "./views.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
const INSTALL = "https://ducter.ai/docs/install";
export const MOVE_PANE = "move";

/** Asks the door while its row or its pages are open. */
export function useMove() {
  useEffect(() => theMove()?.watch(), []);
  return theMove();
}

/** The row in Your devices: a move away, or, while this Ducter is new, one's own brought here. */
export function MoveRow({ open }: { open: () => void }) {
  const v = useMove()?.view;
  const fresh = v?.arriving?.at === "choose" && v.arriving.fresh;
  if (!fresh && v?.leaving?.at !== "idle") return null;
  const title = t(fresh ? "arr.bring" : "mv.row");
  return (
    <Group label={title}>
      <OnwardRow tile={<Tile art={`app/art/${fresh ? "dev_laptop_awake" : "dev_server_awake"}.webp`} />} title={title} line={t(fresh ? "mv.bring.row.line" : "mv.row.line")} onClick={() => (fresh ? say({ do: "choose" }) : open())} />
    </Group>
  );
}

/** What of a move this page knows by itself: who is signed in here, and what kind of computer it is. */
export function letterFacts() {
  const home = A.devices?.find((d) => d.home);
  const agents = [...new Set((home?.harnesses ?? []).filter((h) => h.installed && h.loggedIn).map((h) => h.harness))];
  const gh = A.ghAt[A.ntDeviceArg("local") ?? ""]?.state === "signed_in";
  const names = [...agents.map((h) => harnessName(h)), ...(gh ? ["GitHub"] : []), ...(A.settings?.memory ? ["Nowledge Mem"] : [])];
  return { names, agents, mac: (home?.platform ?? "").startsWith("darwin") };
}
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : t("chats.and", xs.slice(0, -1).join(t("acct.sep")), xs[xs.length - 1]));

function Para({ lead, children }: { lead: string; children: string }) {
  return (
    <p>
      <b>{lead}</b>
      {A.L.style.spaced ? " " : ""}
      <Kept s={children} />
    </p>
  );
}

function Items({ title, items }: { title: string; items: string[] }) {
  return (
    <section class="mv-items">
      <h4>{title}</h4>
      <ul>
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </section>
  );
}

function Letter() {
  useEffect(() => A.ntGhStatus("local"), []);
  const f = letterFacts();
  return (
    <>
      <h2 class="set-title">{t("mv.row")}</h2>
      <section class="set-card mv-letter">
        <Avatar size={56} state="idle" />
        <div class="mv-words">
          <Para lead={t("mv.take")}>{t("mv.take.what")}</Para>
          <Para lead={t("mv.cant")}>{t("mv.cant.what", f.names.length ? list(f.names) : t("mv.cant.agents"))}</Para>
          <Para lead={t("mv.stay")}>{t(f.mac ? "mv.stay.mac" : "mv.stay.other")}</Para>
          <Para lead={t("mv.apps")}>{t("mv.apps.what")}</Para>
        </div>
      </section>
      <Fold title={t("mv.items")}>
        <Items title={t("mv.items.goes")} items={["mv.item.talk", "mv.item.made", "mv.item.partners", "mv.item.saved", "mv.item.devices", "mv.item.chats"].map((k) => t(k))} />
        {f.names.length > 0 && <Items title={t("mv.items.redo")} items={f.names} />}
        <Items title={t("mv.items.stays", oldName())} items={[t("mv.item.code"), ...(f.mac ? [t("mv.item.mac")] : [])]} />
      </Fold>
      <Foot hint={t("mv.nothing")}>
        <Btn kind="primary" label={t("mv.next")} onClick={() => ((MV.step = "where"), A.changed())} />
      </Foot>
    </>
  );
}

const Foot = (p: { hint: string; children: ComponentChildren }) => (
  <div class="mv-next">
    {p.children}
    <small>
      <Kept s={p.hint} />
    </small>
  </div>
);

function Where() {
  const c = theMove();
  const b = c?.view?.broke;
  const set = (k: "address" | "code", v: string) => ((MV[k] = v), A.changed());
  const ok = !!MV.address.trim() && !!MV.code.trim();
  const at = b?.why === "unreachable" || b?.why === "not_home_network";
  const code = b?.why === "wrong_code" || b?.why === "expired";
  return (
    <>
      <h2 class="set-title">{t("mv.where")}</h2>
      <form onSubmit={(e) => e.preventDefault()}>
        <Group label={t("mv.new")}>
          <ol class="chat-steps">
            <Step n={1} text={t("mv.step.install")}>
              <LinkBtn kind="text" size="sm" href={INSTALL} label={t("mv.step.how")} />
            </Step>
            <Step n={2} text={t("mv.step.enter")}>
              <div class="mv-two">
                <GField id="mv-to" label={t("arr.address")} secret={false} value={MV.address} placeholder="http://192.168.1.20:7777" wrong={at} onInput={(v) => set("address", v)} />
                <GField id="mv-with" label={t("arr.code")} secret={false} code value={MV.code} placeholder="ABCD-EFGH-JKMN" wrong={code} onInput={(v) => set("code", v)} />
              </div>
              {b && (
                <p class="mv-why" role="alert">
                  <Kept s={`${whyWords(b)}${A.L.style.spaced ? " " : ""}${t("mv.same")}`} />
                </p>
              )}
              {c?.missed === "go" && (
                <p class="mv-why" role="alert">
                  {t("arr.missed")}
                </p>
              )}
            </Step>
          </ol>
        </Group>
        <Foot hint={t("mv.go.hint")}>
          <Btn kind="primary" label={t("mv.go")} disabled={!ok} busy={c?.doing === "go"} onClick={() => ok && goTo(MV.address, MV.code)} />
        </Foot>
      </form>
    </>
  );
}

/** The two pages, each with its one way back: to the letter, then to Your devices. */
export function MoveSettings({ close }: { close: () => void }) {
  useMove();
  // Closed, it starts again from the letter; the page of the move itself may bring it back to the address.
  useEffect(() => () => void (MV.step = "letter"), []);
  const where = MV.step === "where";
  return (
    <section class="set devices mv-set" key={MV.step}>
      <BackRow label={t(where ? "mv.row" : "devices.title")} onClick={() => (where ? ((MV.step = "letter"), A.changed()) : close())} />
      {where ? <Where /> : <Letter />}
    </section>
  );
}
