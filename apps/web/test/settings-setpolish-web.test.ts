// D720 (setpolish-web): the web Settings pass of 2026-11-30, shot at 390 and 1180, zh and en,
// light and dark (.shots/setpolish-web/). Each test is one finding from its critique:
// - a product's name never breaks inside a Chinese line (做好的文件也存进 Nowledge / Mem);
// - Notifications says what a notification is once (the lede), and quiet hours once (the preview);
// - Chat apps: the apps never set up are rows of one group, iMessage's off state among them;
// - To-do sources: a source's filter is one row that opens, its scope as the row's state;
// - Accounts: own-number's 即将推出 is the group's state, at its head, not squeezing its foot;
// - Your devices: the computers that don't update themselves are named plainly, never in 「」;
// - Passwords & cards and This computer: one left edge and one choice column per card
//   (rendered under the real app.css in headless Chrome at 390 and 1180).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { rendered, withChrome } from "./chrome-probe.ts";
import { keepClauses, keepNames } from "../src/format.ts";
import { strings } from "../src/i18n.ts";
import { chatRuns, chatWhere } from "../src/channels.tsx";
import { filterState } from "../src/todos.tsx";
import { A } from "../src/app.ts";

const src = (f: string) => readFileSync(join(import.meta.dir, "../src", f), "utf8");
const css = readFileSync(join(import.meta.dir, "../static/app.css"), "utf8");
const zh = strings("zh");
const en = strings("en");

describe("a name stays whole in a Chinese line", () => {
  test("Nowledge Mem, Claude Code and a computer's name keep their spaces unbroken", () => {
    expect(keepNames("做好的文件也存进 Nowledge Mem")).toBe("做好的文件也存进 Nowledge\u00a0Mem");
    expect(keepNames("Hetzner Server 上的 Claude Code")).toBe("Hetzner\u00a0Server 上的 Claude\u00a0Code");
    expect(keepNames("已连上 Nowledge Mem Cloud")).toBe("已连上 Nowledge\u00a0Mem\u00a0Cloud");
    expect(keepNames("Macbook Pro M3、MacBook Air 不自动更新。")).toBe("Macbook\u00a0Pro\u00a0M3、MacBook\u00a0Air 不自动更新。");
    // English lines wrap as English does; one word alone is untouched.
    expect(keepNames("Save finished files to Nowledge Mem")).toBe("Save finished files to Nowledge Mem");
    expect(keepNames("用 Codex 想事情")).toBe("用 Codex 想事情");
    expect(keepNames("先在 Ada's MacBook Air 的终端里运行这一行。")).toBe("先在 Ada's\u00a0MacBook\u00a0Air 的终端里运行这一行。");
    // The Settings list keeps its lines the same way (在 … 上运行，用 Claude / Code 想事情 at 390).
    expect(src("views.tsx")).toContain("keepClauses(t(`settings.list.${x.page}`))");
    // A row's line is kept the same way.
    expect(keepClauses("任务做完时，报告和文档存进 Nowledge Mem 的「Ducter」文件夹。")).toContain("Nowledge\u00a0Mem");
  });
  test("a row's title is kept by the shared row", () => {
    expect(src("set-grid.tsx")).toMatch(/<b><Kept s=\{p\.title\} \/><\/b>/);
  });
});

describe("Notifications says each thing once", () => {
  test("the two switches are their titles alone: the lede says what a notification is, the preview says quiet hours", () => {
    const body = src("views.tsx");
    expect(body).not.toContain('t("partner.notify.on.note")');
    expect(body).not.toContain('t("partner.quiet.note")');
  });
});

describe("Chat apps: the ones never set up are one group", () => {
  const v = (kind: string, rest: boolean) => ({ kind, rest });
  test("consecutive resting apps share a group; an app being set up keeps its place between them", () => {
    const runs = chatRuns([v("telegram", false), v("wechat", false), v("slack", true), v("feishu", true), v("dingtalk", true)], (x) => x.rest);
    expect(runs.map((r) => (r.rest ? `[${r.items.map((x) => x.kind).join(",")}]` : r.items[0]!.kind))).toEqual(["telegram", "wechat", "[slack,feishu,dingtalk]"]);
    const split = chatRuns([v("slack", true), v("feishu", false), v("dingtalk", true)], (x) => x.rest);
    expect(split.map((r) => r.items.map((x) => x.kind).join(","))).toEqual(["slack", "feishu", "dingtalk"]);
    expect(split.map((r) => r.rest)).toEqual([true, false, true]);
  });
  test("the group has its heading, and iMessage off is a row in it, said once", () => {
    expect(zh.t("chats.more")).toBe("还能连上");
    expect(en.t("chats.more")).toBe("You can also connect");
    // With nothing connected yet there is no "also" (as To-do sources' 可以加上这些, D589).
    expect(zh.t("chats.more.first")).toBe("可以连上这些");
    expect(en.t("chats.more.first")).toBe("You can connect these");
    // Settings pass 4: an app being set up is not in use yet, so the head counts connected apps only.
    expect(src("channels.tsx")).toContain('apps.some((v) => v.state !== "off") ? "chats.more" : "chats.more.first"');
    expect(zh.t("chats.im.mac.line")).toBe("在 Mac 上的 Ducter 里设置");
    expect(en.t("chats.im.mac.line")).toBe("Set up in Ducter on your Mac");
    expect(src("channels.tsx")).not.toContain('t("chats.im.mac")');
  });
  test("a resting row is short: where to find the partner; the privacy line waits in its first step", () => {
    A.L = zh;
    expect(chatWhere({ kind: "telegram" })).toBe("在 Telegram 里找我");
    expect(chatWhere({ kind: "slack" })).toBe("在 Slack 里找我");
    expect(chatWhere({ kind: "wechat" })).toBe("在微信里找我");
    expect(chatWhere({ kind: "feishu", domain: "lark" })).toBe("在 Lark 里找我");
    expect(chatWhere({ kind: "dingtalk" })).toBe("在钉钉里找我");
    expect(chatWhere({ kind: "wecom" })).toBe("在企业微信里找我");
    A.L = en;
    expect(chatWhere({ kind: "dingtalk" })).toBe("Find me in DingTalk");
    A.L = zh;
    expect(src("channels.tsx")).toContain("title={name} line={chatWhere(v)}");
    // The long trust line is in the setup, on its first step, once.
    const c = src("channels.tsx");
    expect(c).toMatch(/Step n=\{1\}[\s\S]{0,700}chat-trust/);
  });
});

describe("To-do sources: a filter waits behind one row", () => {
  test("its state says the scope, in the person's words", () => {
    A.L = zh;
    expect(filterState({ kind: "github", repos: [] } as never)).toBe("所有仓库");
    expect(filterState({ kind: "github", repos: ["acme/web"] } as never)).toBe("acme/web");
    expect(filterState({ kind: "github", repos: ["acme/web", "acme/api", "acme/ops"] } as never)).toBe("3 个仓库");
    expect(filterState({ kind: "obsidian", folder: "", label: "" } as never)).toBe("整个库");
    expect(filterState({ kind: "obsidian", folder: "Work", label: "" } as never)).toBe("Work");
    expect(filterState({ kind: "obsidian", folder: "Work", label: "#todo" } as never)).toBe("Work 里带 #todo 的");
    expect(filterState({ kind: "obsidian", folder: "", label: "#todo" } as never)).toBe("带 #todo 的");
    A.L = en;
    expect(filterState({ kind: "github", repos: ["a/b", "c/d"] } as never)).toBe("2 repositories");
    expect(filterState({ kind: "obsidian", folder: "", label: "" } as never)).toBe("The whole vault");
    expect(filterState({ kind: "obsidian", folder: "Work", label: "#todo" } as never)).toBe("#todo in Work");
    A.L = zh;
  });
  test("the fields live under an OpenRow", () => {
    const body = src("todos.tsx");
    expect(body).toMatch(/<OpenRow tile=\{<Tile \/>\} title=\{t\("todos\.scope"\)\}/);
  });
});

describe("Accounts: calls from your own number", () => {
  test("an unbuilt act is one row: its clay, the title once, 即将推出 as the quiet second line", () => {
    const body = src("own-phone.tsx");
    expect(body).toContain('name={t("own.title")}');
    expect(body).toContain('line={t("own.away.soon")}');
    expect(body).not.toContain("own.away.soon.row");
    expect(body).not.toContain("own.away.how");
    expect(body).not.toContain("own.away.speak");
    expect(zh.t("own.title")).toBe("用你自己的号码打");
    expect(en.t("own.title")).toBe("Call from your own number");
    expect(zh.t("own.away.soon")).toBe("即将推出");
    expect(en.t("own.away.soon")).toBe("Coming soon");
  });
});

describe("Agent messaging: received on another computer", () => {
  test("a short title and one line, never a bold two-line sentence", () => {
    // Batch D: the row is the partner's own voice: 我的消息, with the other home as the only name.
    expect(zh.t("peers.elsewhere.title", "另一台电脑")).toBe("我的消息在另一台电脑上收");
    expect(zh.t("peers.elsewhere.line")).toBe("这台不用再收。");
    expect(en.t("peers.elsewhere.title", "another computer")).toBe("My messages go to another computer");
    expect(src("memory.tsx")).toContain('t(away ? "peers.elsewhere.away" : "peers.elsewhere.title", otherWhere(b))');
  });
});

describe("Your devices: who doesn't update itself is said plainly", () => {
  test("no 「」 around the computers' names", () => {
    expect(zh.t("settings.versions.night.others", "Macbook Pro M3、MacBook Air")).toBe("Macbook Pro M3、MacBook Air 不自动更新。");
    expect(en.t("settings.versions.night.others", "Macbook Pro M3, MacBook Air")).toBe(" Macbook Pro M3, MacBook Air don't update themselves.");
  });
});

// Batch C: one update is said once. The hero line and the shared primary 更新 button live in one
// place (Your devices on the web, 关于 on the Mac); a row speaks only when the hero can't update it;
// the computers that need a hand share one installer block. D690/D707's plan and notNow lines stay.
describe("Updates are said once (Batch C)", () => {
  const dv = (o: Record<string, unknown>) => ({ id: "d", name: "MacBook", kind: "laptop", platform: "darwin-arm64", state: "awake", version: "0.0.93", harnesses: [], abilities: [], ...o }) as any;
  const at = { current: "0.0.93", latest: "0.0.94", available: true };

  test("one hero line and one primary button; the Overview no longer carries the update", async () => {
    const { A } = await import("../src/app.ts");
    const { offerLine } = await import("../src/updateall.tsx");
    A.L = zh;
    expect(offerLine(1)).toBe("有一项更新可以装。");
    expect(offerLine(4)).toBe("有 4 项更新可以装。");
    expect(en.t("need.update.one")).toBe("One update is ready.");
    // The offer card's head is the hero line, not the old count title; it has one primary button.
    const body = src("updateall.tsx");
    expect(body).toContain("offerLine(");
    expect(body).not.toContain('t(n === 1 ? "upall.title.one" : "upall.title", n)');
    expect(body.match(/kind="primary"/g)?.length).toBe(1);
    // The Settings brief and a pushed pane's head no longer say it with their own button.
    const { setNeeds } = await import("../src/settings-home.tsx");
    const saved = { settings: A.settings, connections: A.connections, devices: A.devices, agents: A.agents, updateAll: A.updateAll };
    try {
      A.settings = {} as any;
      A.connections = [];
      A.devices = [];
      A.agents = [];
      A.updateAll = { offer: [{ key: "ducter:local", kind: "ducter", device: "local", deviceName: "hel", from: "0.0.93", to: "0.0.94", state: "queued", at: "" }], notNow: [] } as any;
      expect(setNeeds().some((n) => n.key === "update")).toBe(false);
    } finally {
      Object.assign(A, saved);
    }
  });

  test("a device row says 有更新 only when the hero can't update it", async () => {
    const { updatableFromHere } = await import("../src/updateall.tsx");
    const self = dv({ id: "h", update: { ...at, how: "self" } });
    expect(updatableFromHere(self)).toBe(true);
    expect(updatableFromHere({ ...self, state: "asleep" })).toBe(false);
    const app = dv({ id: "m", update: { ...at, how: "app", fromHere: true } });
    expect(updatableFromHere(app)).toBe(true);
    expect(updatableFromHere({ ...app, update: { ...at, how: "app" } })).toBe(false);
    expect(updatableFromHere(dv({ update: { ...at, how: "manual" } }))).toBe(false);
    // The devices list asks this, not the bare 有更新.
    expect(src("devcard.tsx")).toContain("behind(dv.update) && !updatableFromHere(dv)");
  });

  test("two computers that need the same line share one installer block", async () => {
    const { installerLines, updatableFromHere } = await import("../src/updateall.tsx");
    const groups = installerLines([
      dv({ id: "m1", name: "MacBook Pro M3", update: { ...at, how: "app" } }),
      dv({ id: "m2", name: "MacBook Air", update: { ...at, how: "app" } }),
      dv({ id: "h", name: "Hetzner Server", update: { ...at, how: "self" } }),
    ]);
    // D851: the block says why once for both (the same reason), in place of 在…上各运行一次.
    expect(groups).toEqual([{ line: "curl -fsSL https://ducter.ai/install.sh | sh", names: ["MacBook Pro M3", "MacBook Air"], why: "devup.how.app.many" }]);
    expect(installerLines([dv({ id: "m1", name: "MacBook Air", update: { ...at, how: "app" } })])[0]?.why).toBe("devup.how.app.one");
    const boxed = dv({ id: "n1", name: "NAS", update: { ...at, how: "image" } });
    expect(updatableFromHere(boxed)).toBe(false);
    expect(installerLines([boxed])).toEqual([{ line: "docker compose pull && docker compose up -d --force-recreate", names: ["NAS"], why: "devup.how.image.one" }]);
    // The offer card renders them once each, on the shared code-block control.
    const body = src("updateall.tsx");
    expect(body).toContain("installerLines(");
    expect(body).toContain("<CopyLine");
    expect(body.match(/<CopyLine/g)?.length).toBe(1);
  });

  test("the code block is a dark surface in dark mode, with contrast", () => {
    // The line block reads the code-line tokens; the dark paper uses surface-sunken, never the ink inverted.
    expect(css).toMatch(/\.lend-copy\.line \{[^}]*background: var\(--cmd-ground\)/);
    expect(css).toMatch(/\.lend-copy\.line code \{[^}]*color: var\(--cmd-ink\)/);
    const vars = (block: string) => {
      const out: Record<string, string> = {};
      for (const m of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
      return out;
    };
    const root = vars(/:root \{([\s\S]*?)\n\}/.exec(css)![1]!);
    const dark = vars(/:root\[data-theme="dark"\] \{([\s\S]*?)\n\}/.exec(css)![1]!);
    const resolve = (v: Record<string, string>, name: string, depth = 0): string => {
      const key = name.replace(/^--/, "");
      const raw = v[key] ?? root[key] ?? "";
      const m = /^var\(--([\w-]+)\)/.exec(raw);
      return m && depth < 5 ? resolve(v, m[1]!, depth + 1) : raw;
    };
    const lin = (hex: string) => {
      const n = parseInt(hex.replace("#", ""), 16);
      const ch = (x: number) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
      return 0.2126 * ch(((n >> 16) & 255) / 255) + 0.7152 * ch(((n >> 8) & 255) / 255) + 0.0722 * ch((n & 255) / 255);
    };
    const ratio = (a: string, b: string) => {
      const x = lin(a), y = lin(b);
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    for (const [mode, v] of [["light", root], ["dark", { ...root, ...dark }]] as const) {
      const ground = resolve(v, "--cmd-ground");
      const ink = resolve(v, "--cmd-ink");
      expect(ratio(ground, ink), `${mode}: code ink on its ground`).toBeGreaterThanOrEqual(4.5);
      if (mode === "dark") expect(lin(ground), "dark: a dark slab, not the ink inverted").toBeLessThan(lin(ink));
    }
  });
});

// ---------- geometry, under the real app.css ----------

const seg = (id: string, opts: string[]) =>
  `<div class="seg" id="${id}" role="radiogroup">${opts.map((o, i) => `<button class="${i === 0 ? "on" : ""}">${o}</button>`).join("")}</div>`;

const probe = (w: number) => `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>${css}
html,body{margin:0;height:auto;background:var(--bg)}
#probe{margin:0 auto;width:${w < 700 ? 390 : 608}px;max-width:100%}
</style></head><body>
<div id="probe" class="set-page pushed">
  <section class="set"><h3>密钥</h3>
    <div class="set-card">
      <label class="switch col" id="keys-switch"><span>让任务向你要密钥<small>任务要密钥时，在对话里问你要。</small></span><input type="checkbox" role="switch" checked></label>
      <button class="set-row" id="key-row"><span class="af-mark"></span><span class="grow"><b id="key-title">DigitalOcean 部署用的令牌</b><small>DO_TOKEN</small></span></button>
    </div>
  </section>
  <section class="set">
    <div class="set-card choice-col">
      <div class="chat-row flat"><span class="grow"><b>浅色和深色</b></span>${seg("s1", ["跟随系统", "浅色", "深色"])}</div>
      <div class="chat-row flat"><span class="grow"><b>打开的任务</b><small>紧凑：头像缩到标题旁边，一屏多看几行。</small></span>${seg("s2", ["宽松", "紧凑"])}</div>
      <div class="chat-row flat"><span class="grow"><b>界面语言</b><small>只改这里的界面；回你用的语言在「伙伴」里。</small></span>${seg("s3", ["跟随系统", "中文", "English"])}</div>
    </div>
  </section>
</div>
<script>
window.__align = () => {
  const bad = [];
  const x = (s) => document.querySelector(s).getBoundingClientRect();
  const sw = document.querySelector('#keys-switch > span').getBoundingClientRect().left;
  const col = x('#key-title').left;
  if (Math.abs(sw - col) > 1) bad.push('keys switch words ' + sw.toFixed(1) + ' vs the card text column ' + col.toFixed(1));
  const lefts = ['#s1', '#s2', '#s3'].map((s) => x(s).left);
  const rights = ['#s1', '#s2', '#s3'].map((s) => x(s).right);
  if (Math.max(...lefts) - Math.min(...lefts) > 1) bad.push('choice tracks start at ' + lefts.map((v) => v.toFixed(1)).join(', '));
  if (Math.max(...rights) - Math.min(...rights) > 1) bad.push('choice tracks end at ' + rights.map((v) => v.toFixed(1)).join(', '));
  return bad;
};
</script></body></html>`;

describe("one left edge, one choice column", () => {
  rendered("the keys switch keeps the card's text column; a card's choice tracks share one column (390 and 1180)", async () => {
    const out: string[] = [];
    await withChrome(async (tab) => {
      for (const w of [390, 1180]) {
        await tab.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
        await tab.show(probe(w), "__align");
        // At 390 the tracks drop under their words at the text column's width: they share edges too.
        for (const b of (await tab.probe<string[]>("window.__align()")) ?? []) out.push(`${w}: ${b}`);
      }
    });
    expect(out).toEqual([]);
  });
});

// Batch E: one left edge in each pane head (the lede, its note, its 怎么做到的), and a row without
// a tile loses the tile column at 480 and under (the craft list).
describe("Batch E: the pane head's one edge and the phone's tile column", () => {
  const probe = (w: number) => `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>${css}
html,body{margin:0;background:var(--bg)} #probe{margin:0 auto;width:${w < 700 ? 390 : 608}px;max-width:100%}
</style></head><body>
<div id="probe" class="set-page pushed">
  <div class="pane-says"><span class="avatar" style="width:36px;height:36px;flex:none;border-radius:50%;background:var(--accent)"></span><div class="ps-words"><p class="ps-say" id="say">付款、密码这类事不会发到这里。</p></div></div>
  <p class="small lede-note" id="note">付款、密码这类事不会发到这里。</p>
  <div class="how" id="how"><button type="button" class="qlink how-tap">怎么做到的</button></div>
  <section class="set"><div class="set-card chat-app">
    <div class="chat-row" id="bare"><span class="grow"><b id="bare-title">我替你在电话里说</b></span></div>
    <div class="chat-row tiled" id="tiled"><span class="g-tile" aria-hidden="true"></span><span class="grow"><b id="tiled-title">在钉钉里找我</b></span></div>
    <div class="g-open-row" id="orow"><button class="g-open"><span class="g-tile" aria-hidden="true"></span><span class="grow"><b id="orow-title">我看哪些</b></span></button></div>
  </div></section>
</div>
<pre id="result"></pre>
<script>
{
  const r = (id) => document.getElementById(id).getBoundingClientRect();
  const notePad = parseFloat(getComputedStyle(document.getElementById('note')).paddingLeft) || 0;
  const lefts = [r('say').left, r('note').left + notePad, document.querySelector('.how-tap').getBoundingClientRect().left];
  const row = document.getElementById('bare');
  const tiled = document.getElementById('tiled');
  document.getElementById('result').textContent = JSON.stringify({
    w: ${w}, lefts,
    headOneEdge: Math.max(...lefts) - Math.min(...lefts),
    barePad: parseFloat(getComputedStyle(row).paddingLeft),
    tiledPad: parseFloat(getComputedStyle(tiled).paddingLeft),
    bareInset: r('bare-title').left - row.getBoundingClientRect().left,
    orowInset: r('orow-title').left - document.getElementById('orow').getBoundingClientRect().left,
  });
}
</script></body></html>`;

  rendered("the lede, its note and 怎么做到的 share one x; a tileless row drops its column at 390", async () => {
    await withChrome(async (tab) => {
      for (const w of [390, 1180]) {
        await tab.send("Emulation.setDeviceMetricsOverride", { width: w, height: 1000, deviceScaleFactor: 1, mobile: false });
        await tab.show(probe(w), "document.getElementById('result')?.textContent");
        const got = JSON.parse(await tab.probe<string>("document.getElementById('result').textContent")) as { headOneEdge: number; barePad: number; tiledPad: number; bareInset: number; orowInset: number };
        expect(got.headOneEdge, `${w}: the pane head has more than one left edge`).toBeLessThanOrEqual(1);
        if (w === 390) {
          expect(got.barePad, "390: a row without a tile keeps the tile column").toBe(16);
          expect(got.bareInset, "390: its words start on the card's edge").toBe(16);
          expect(got.orowInset, "390: an open row with no mark drops its empty tile column").toBe(16);
        } else {
          expect(got.barePad, "1180: a row without a tile keeps the shared text column").toBe(68);
          expect(got.bareInset, "1180: its words keep the text column").toBe(68);
          expect(got.orowInset, "1180: an open row with no mark keeps the shared text column").toBe(68);
        }
        expect(got.tiledPad, `${w}: a tiled row keeps its tile`).toBe(16);
      }
    });
  });
});
