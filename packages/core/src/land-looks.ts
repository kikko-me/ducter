// D1288: which picture a thing wears on the land. Given once, when it arrives, and kept with it. No two on the land have the same
// shape and colour while another is free. Until a model may say what a thing is about, only a word in its name does, and
// only one that means little else: a plain house says nothing, a wrong object says something untrue.

/** Every picture there is: the shape, then its colours (a number when it isn't the 0 one). The design's list; the first is the first given. */
export const PICTURES: Record<string, string> = {
  basket: "green", blender: "teal", bell: "red gold", bin: "slate", book: "plum teal", broom: "red", bug: "red blue lime", cake: "pink", calendar: "blue green", camera: "ink", car: "sky", chain: "sky", chats: "teal sky gold",
  checklist: "gold teal", cloud: "pink teal", crate: "green", db: "violet teal", drawer: "gold teal", flask: "teal pink", funnel: "violet", gear: "slate gold", gift: "red green", glasses: "plum", health: "green", house: "red",
  key: "gold lime red", keycap: "green", laptop: "sky green", lock: "gold teal", mail: "sky gold", mic: "violet", moon: "gold", note: "plum", palette: "blue", paper: "blue", phone: "ink", photo: "brown teal", plug: "violet green",
  pot: "sky red", receipt: "violet red", rocket: "red blue", rooms: "teal", scales: "brown", scissors: "red", search: "blue red-1", shield: "blue green", suitcase: "teal brown", sync: "teal violet", table: "green gold sky", tiles: "pink",
  watch: "teal red", web: "sky plum",
  hut: "blue gold teal violet pink green slate brown",
};
/** The plain house, and what is left when every house is taken: a slab with the first word of its name on it. */
const PLAIN = "hut", LAST = "slab-none-0";
const colours = (kind: string) => (PICTURES[kind] ?? "").split(" ").filter(Boolean).map((c) => `${kind}-${c}${/\d$/.test(c) ? "" : "-0"}`);

/** Words that mean this and little else. Left out on purpose: book, key, note, table, watch, plug, image, build, schedule, 设置, 比较, 主题. */
const WORDS: [kind: string, en: string, zh: string][] = [
  ["basket", "grocery|groceries", "买菜|超市"],
  ["bell", "notifications?", "提醒"],
  ["bin", "trash", "回收站"],
  ["book", "documentation", "文档"],
  ["broom", "clean ?up", "清理"],
  ["bug", "bugs?|crash(?:es|ed|ing)?", "崩溃|闪退"],
  ["cake", "birthday", "生日"],
  ["calendar", "calendar", "日历|日程"],
  ["camera", "webcam", "摄像头|相机"],
  ["car", "driving licen[cs]e|parking", "驾照|租车|停车"],
  ["chats", "comments?", "评论|留言"],
  ["checklist", "checklist", "清单|表单"],
  ["cloud", "uploads?", "上传"],
  ["db", "databases?|sqlite|postgres(?:ql)?|mysql", "数据库"],
  ["drawer", "archives?|backups?", "归档|备份"],
  ["funnel", "filters?", "筛选"],
  ["gift", "gifts?", "礼物"],
  ["house", "house", "装修|房租|搬家"],
  ["key", "log-?in|sign-?in", "登录|钥匙"],
  ["keycap", "shortcuts?|hotkeys?", "快捷键"],
  ["laptop", "laptop", "笔记本电脑"],
  ["lock", "passwords?|permissions?", "密码|权限"],
  ["mail", "e-?mails?|inbox", "邮件|邮箱"],
  ["mic", "microphone|podcast", "录音|麦克风|播客"],
  ["moon", "dark mode|night mode", "深色|夜间模式"],
  ["palette", "colou?rs?|palette", "配色"],
  ["phone", "iphone|android", "手机"],
  ["photo", "photos?", "照片|图片|贴图"],
  ["plug", "plug-?ins?|extensions?", "插件"],
  ["pot", "recipes?", "菜谱|年夜饭"],
  ["receipt", "invoices?|receipts?", "发票|账单|报销"],
  ["rocket", "releases?", "发版|发布"],
  ["search", "search", "搜索"],
  ["shield", "security|privacy", "隐私"],
  ["suitcase", "flights?|hotels?|travel", "旅行|出差|机票|酒店|车票"],
  ["sync", "syncs?|syncing", "同步"],
  ["table", "spreadsheets?|csv|excel", "表格"],
  ["tiles", "translations?|i18n", "翻译"],
  ["watch", "timeouts?|latency", "超时|耗时"],
  ["web", "websites?|web ?pages?|landing page", "网站|网页|官网"],
];
const READ = WORDS.map(([kind, en, zh]) => ({ kind, at: new RegExp(`(?<![\\w-])(?:${en})(?![\\w-])|${zh}`, "i") }));

/** What a name says it is about, the first word first. */
export function kindsIn(name: string): string[] {
  return READ.flatMap(({ kind, at }) => ((m) => (m ? [{ kind, from: m.index, long: m[0].length }] : []))(at.exec(name)))
    .sort((a, b) => a.from - b.from || b.long - a.long)
    .map((x) => x.kind);
}

/** A picture for what is called so; `taken`: those on the land now. */
export function pictureFor(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (const kind of [...kindsIn(name), PLAIN]) {
    const free = colours(kind).find((k) => !used.has(k));
    if (free) return free;
  }
  return LAST;
}
