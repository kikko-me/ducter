// D815: 说一声就改 / Change a setting by saying it. How each setting in Find a setting's index
// (web setfind.ts SET_INDEX and Mac setfind.go setIndex: the same ids) can be changed from the
// conversation. One table, read by core (the partner's setting_change verb) and by both clients'
// tests, so a setting added to either index without a word here fails a test, as an unindexed
// switch already does (D663).
//
//   set:      the home holds it; the partner changes it through Settings' own write (the store's
//             set, the same one settings_set calls) and a line under its reply says so with Undo.
//             A change that lets something in (D61's floor: sends, pays, deletes, grants access,
//             widens Without asking) is not applied: it becomes a card the person taps.
//   device:   each device's own (light and dark, the interface language, an opened task's density,
//             reading replies aloud; D866): the Ducter app the person wrote from changes
//             at once and its line offers Undo; every other device's line changes the device it is
//             tapped on. The home never reaches into a device's own choice.
//   verb:     another of the partner's verbs keeps it already (brain_switch, new_tasks, …).
//   settings: never by talk: a sign-in, a key, a pairing, a connection, something that installs,
//             a device's own choice, or a page to look at. A line under the reply opens it in
//             Settings, landed on its row (D663's jump).

export type TalkHow = "set" | "device" | "verb" | "settings";

/** Why a setting is only changed in Settings (the partner says it in its own words). */
export type NotByTalk = "sign_in" | "key" | "pairing" | "connect" | "install" | "device" | "view";

export interface TalkEntry {
  how: TalkHow;
  /** verb: the partner verb that keeps it. */
  verb?: string;
  /** settings: why not by talk. */
  why?: NotByTalk;
}

/** Every id either client's Find a setting index has, and how it can be changed by talk. */
export const SETTING_TALK: Record<string, TalkEntry> = {
  ghsign: { how: "settings", why: "sign_in" }, // D1145: GitHub on a computer
  // 伙伴 / Partner
  name: { how: "verb", verb: "partner (do=rename)" },
  thinks: { how: "verb", verb: "brain_switch" },
  model: { how: "verb", verb: "brain_switch" },
  effort: { how: "verb", verb: "brain_switch" },
  tasks: { how: "verb", verb: "new_tasks" },
  newtasks: { how: "verb", verb: "new_tasks" },
  add: { how: "settings", why: "sign_in" },
  key: { how: "settings", why: "key" },
  handoff: { how: "set" },
  talk: { how: "verb", verb: "partner (do=set language)" },
  records: { how: "settings", why: "view" },
  trust: { how: "verb", verb: "without_asking" },
  partners: { how: "verb", verb: "partner" },
  // 记忆 / Memory
  memory: { how: "set" },
  about: { how: "verb", verb: "memory_search" },
  rules: { how: "verb", verb: "rule_save" },
  memplace: { how: "settings", why: "device" },
  memtalk: { how: "settings", why: "connect" }, // D822: what leaves for Mem is the person's own switch
  memtoday: { how: "settings", why: "connect" }, // D905: the same, for the lines in Working Memory
  // Agent 通信 / Agent messaging
  peers: { how: "set" },
  // D846: 夜里可以替你问同事的伙伴 / At night, ask colleagues' partners for you (on: a card the person taps).
  nightasks: { how: "set" },
  handed: { how: "set" }, // D1222: goes ahead inside what they handed over
  standin: { how: "set" }, // D965: answered as you said, on or off by saying it
  // D850: 准则以内的同事请求，直接替你办 / Handle colleagues' requests your rules cover (on: a card; 停 / stop: off at once).
  peerrules: { how: "verb", verb: "peer_rule" },
  // 通知 / Notifications
  notify: { how: "set" },
  quiet: { how: "set" },
  proactive: { how: "set" },
  budget: { how: "set" },
  wait: { how: "set" },
  // 账号 / Accounts
  read: { how: "settings", why: "sign_in" },
  calls: { how: "settings", why: "sign_in" },
  own: { how: "settings", why: "pairing" },
  // 待办来源 / To-do sources, 导入 / Import
  github: { how: "settings", why: "connect" },
  obsidian: { how: "settings", why: "connect" },
  lody: { how: "settings", why: "connect" },
  // 聊天软件 / Chat apps
  telegram: { how: "settings", why: "pairing" },
  slack: { how: "settings", why: "pairing" },
  feishu: { how: "settings", why: "pairing" },
  dingtalk: { how: "settings", why: "pairing" },
  wecom: { how: "settings", why: "pairing" },
  wechat: { how: "settings", why: "pairing" },
  imessage: { how: "settings", why: "pairing" },
  decide: { how: "settings", why: "key" }, // D969: a key the person pastes, and their words go to TypeSafe
  // 密码和银行卡 / Passwords & cards
  signins: { how: "settings", why: "key" },
  onepassword: { how: "settings", why: "key" }, // D1156: a token the person pastes; talk opens the page and sets nothing
  cards: { how: "settings", why: "key" },
  details: { how: "settings", why: "key" },
  keys: { how: "settings", why: "key" },
  uses: { how: "settings", why: "view" },
  // 你的设备 / Your devices, 更新和关于 / Updates and about
  autoupdate: { how: "set" },
  versions: { how: "settings", why: "view" },
  move: { how: "settings", why: "device" }, // D1211: to another computer, with its own page and code
  bring: { how: "settings", why: "device" },
  folder: { how: "settings", why: "device" },
  backup: { how: "settings", why: "key" }, // D1212: a place, and a passphrase shown once on the page
  devices: { how: "settings", why: "pairing" },
  lend: { how: "settings", why: "pairing" },
  remove: { how: "settings", why: "pairing" },
  logs: { how: "settings", why: "view" },
  docs: { how: "settings", why: "view" },
  report: { how: "settings", why: "view" },
  welcome: { how: "settings", why: "view" },
  // 外观和声音 / Look and sound, 这台手机 / This phone, 插件 / Plugins
  theme: { how: "device" },
  look: { how: "settings", why: "device" },
  looks: { how: "settings", why: "device" },
  plugins: { how: "settings", why: "install" },
  density: { how: "device" },
  menubar: { how: "settings", why: "device" },
  uilang: { how: "device" },
  details2: { how: "settings", why: "device" },
  sound: { how: "settings", why: "device" },
  voicekey: { how: "settings", why: "device" },
  readback: { how: "device" },
};

/**
 * The device-own settings talk can change, and their values as both clients have them (web
 * settings-more.tsx, app.ts setUiLang, voice.tsx; Mac hints.go Local): the look (D302), the interface
 * language ("system" is the clients' "auto"), an opened task's density (D457) and reading the reply to
 * a voice message aloud (D305).
 */
export const DEVICE_VALUES: Record<string, readonly string[]> = {
  theme: ["system", "light", "dark"],
  uilang: ["system", "zh", "en"],
  density: ["comfortable", "compact"],
  readback: ["on", "off"],
};
