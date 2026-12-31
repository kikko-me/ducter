// D1262: a key of no known format. What is kept, condensed or sent on of the person's words must not carry
// one, and a provider's next format is on no list. Three signs, none of them a list of providers:
// - how random it is, for its length: "x.y" of two random parts, or one long random run;
// - what stands beside it: a word for a key, or an Authorization header;
// - what it answers: a card that asked for one (asksForKey), whatever it looks like.
// File names, commit ids, versions, domains, uuids, dates and our own ids are no keys and stay as they are.
// Only what lives on in a start or a digest is read so (redactWith's `looks`): a key given for a job must arrive.

const VOWEL = /[aeiouy]/i;
const HEX = /^(?:[0-9a-f]+|[0-9A-F]+)$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Words with an id at the end: "agent-" and a uuid, "worktree-agent-a55f33cfcf026e6c1". */
const NAMED = /^(?:[a-z]{2,}[-_:])+(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{7,20})$/i;
/** 26 characters of time and chance that name a thing (a ULID). */
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const EXT = /\.(?:[cm]?[jt]sx?|json|ya?ml|toml|md|txt|csv|pdf|docx?|xlsx?|pptx?|png|jpe?g|gif|webp|svg|mp[34]|mov|heic|zip|t?gz|tar|dmg|apk|ipa|exe|sh|py|go|rs|swift|java|kt|html?|css|sql|db|log|lock|env|pem|key|conf|ini|wasm|map|plist)$/i;
/** Ids that open nothing: a tool call's or a message's, an address on a chain, a line of a diff, a build's stamp, a checksum. */
const ID = /^(?:(?:srv)?toolu|msg|msgbatch|req|resp|call|chatcmpl|run|evt|event|file|session|cse|agent|env|thread|item|rs|fc|prj|dpl|team)[-_][A-Za-z0-9]{6,}$|^0x[0-9a-f]+$|^diff-[0-9a-f]{32,64}(?:[LR]\d+(?:-[LR]?\d+)?)?$|^sha\d{3}[-:]|^v?\d+\.\d+[.\d]*(?:[-+].*)?$|^(?:\d{8}T?\d{4,6}Z?|\d{4}-\d\d-\d\d(?:T.*)?)(?:[-_.+][A-Za-z0-9]{1,16})*$/i;
/** Names of ours: t_0097, kp_1a2b3c4d5e, act_t_0097_merge. */
const OURS = /^(?:t|kp|n|q|w|s|m|job|act|dec|art|app|msg|cmd|wt)_[a-z0-9]+(?:_[a-z0-9]+)*$/;

/** Letters that can be a word or a piece of one: a vowel, and no more consonants in a row than words have. */
const word = (w: string) => w.length >= 4 && VOWEL.test(w) && !/[bcdfghjklmnpqrstvwxz]{4}/i.test(w);

/** How much of a name reads as words, numbers and short codes ("start-size-d1262", "ReplyTook2"), 0 to 1. */
function wordShare(t: string): number {
  let read = 0;
  let all = 0;
  for (const p of t.split(/[^A-Za-z0-9]+/)) {
    if (!p) continue;
    all += p.length;
    if (/^\d+$/.test(p) || /^[A-Za-z]{1,4}\d{1,6}$/.test(p) || /^\d{1,4}[A-Za-z]{1,2}$/.test(p) || (p.length <= 5 && /^[a-z]+$/i.test(p))) {
      read += p.length;
      continue;
    }
    for (const w of p.match(/[A-Z]?[a-z]{3,}|[A-Z]{4,}/g) ?? []) if (word(w)) read += w.length;
  }
  return all ? read / all : 1;
}

/** Changes between a letter and a digit, or from a small letter to a capital, for each step: 0.4 and up by chance, 0.2 in a name. */
function breaks(t: string): number {
  let n = 0;
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1]!;
    const b = t[i]!;
    if (/\d/.test(a) !== /\d/.test(b) || (/[a-z]/.test(a) && /[A-Z]/.test(b))) n++;
  }
  return n / Math.max(1, t.length - 1);
}

/** One run without dots, by chance rather than by a person: long enough for its mix of characters. */
function random(t: string, min: number): boolean {
  const bare = t.replace(/[^A-Za-z0-9]/g, "");
  if (bare.length < min || !/[A-Za-z]/.test(bare) || UUID.test(t) || NAMED.test(t) || ULID.test(t) || HEX.test(bare)) return false;
  const pieces = t.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (bare.length / pieces.length < 6 && bare.length < 32) return false; // many short codes
  const mixed = /[a-z]/.test(bare) && /[A-Z]/.test(bare);
  if (!/\d/.test(bare)) return bare.length >= 28 && mixed && breaks(bare) >= 0.15 && wordShare(t) < 0.45;
  return wordShare(t) < 0.6 && breaks(bare) >= 0.16;
}

/** A part of "x.y": random, or a long run of hex (one id, one secret). */
const part = (p: string) => random(p, 10) || (HEX.test(p) && p.length >= 16 && /\d/.test(p) && /[a-f]/i.test(p)) || UUID.test(p);
/** The other half beside a part that is: no word and no number. */
const half = (p: string) => p.length >= 8 && /[A-Za-z]/.test(p) && (/\d/.test(p) ? breaks(p) >= 0.1 || wordShare(p) < 0.5 : breaks(p) >= 0.15 && wordShare(p) < 0.6);

/** Whether a word of a text is a key by its looks alone. */
export function randomKey(t: string): boolean {
  if (ID.test(t) || EXT.test(t) || OURS.test(t)) return false;
  if (t.includes(".")) {
    const ps = t.split(".");
    const odd = ps.some(part) ? ps.filter((p) => part(p) || half(p)) : [];
    if (odd.length >= 2 && odd.join("").length >= 24 && !odd.every((p) => UUID.test(p))) return true;
    return ps.some((p) => random(p, 24));
  }
  return random(t, 24);
}

/** Whether a word reads as a name, a file, a version, an address or an id: no key even beside a word for one. */
function plain(t: string): boolean {
  if (ID.test(t) || EXT.test(t) || UUID.test(t) || NAMED.test(t) || /^\d{4}-\d\d-\d\d(?:T|$)/.test(t) || /[<>$|\\]/.test(t) || OURS.test(t) || /^v?\d+(?:\.\d+)+/.test(t)) return true;
  if (HEX.test(t)) return t.length <= 12 || !/[a-f]/i.test(t);
  return wordShare(t) >= 0.75;
}

/** A word for a key, in the languages they write in. */
const KEY_WORD = /(?:api[ _-]?|access[ _-]?|private[ _-]?|secret[ _-]?)?\bkeys?\b|\bsecrets?\b|\btokens?\b|\bpass(?:word|wd|phrase|code)s?\b|\bpwd\b|\bcredentials?\b|密钥|密匙|秘钥|钥匙|私钥|口令|密码|令牌|凭证|授权码/gi;
/** The same, to ask with: `test` on a /g pattern leaves its place in it, and the next text would be read from there. */
const HAS_KEY_WORD = new RegExp(KEY_WORD.source, "i");
const PASS_WORD = /^(?:pass|pwd|密码|口令)/i;
const VALUE = /[^\s"'`“”‘’「」，。；：、,;<>()（）\[\]{}\uE000-\uE001]+/g;
/** Said between the word and what isn't a key: "the token bug is in commit 4f4f…". */
const NAMES = /\b(?:commit|sha\d*|hash|rev(?:ision)?|digest|branch|build)\b|提交|分支/i;

/** Beside a word for a key: letters and digits, or capitals where no name has them. Base64 has "/" in it, and so has a path. */
function odd(t: string): boolean {
  if (t.length < 12 || !/[A-Za-z]/.test(t) || plain(t)) return false;
  if (t.includes("/")) return t.length >= 20 && !/[.~-]/.test(t) && wordShare(t) < 0.5 && breaks(t) >= 0.15;
  return /\d/.test(t) || (t.length >= 16 && breaks(t) >= 0.15 && wordShare(t) < 0.5);
}

const bare = (t: string) => t.replace(/^[=:]+|[.:!?！？]+$/g, "");

/** An Authorization header's value, whatever its shape, and the key headers' beside it. */
const HEADER = /((?:proxy-)?authorization["']?\s*[:=]\s*["']?(?:(?:bearer|basic|token|digest|apikey)\s+)?|x-[a-z-]*(?:key|token|secret)["']?\s*[:=]\s*["']?)([^\s"'`,;\uE000\uE001]{6,})/gi;

/** What an address says in the open: a sign-in's own marks (OAuth's state, nonce, client_id and challenge open nothing by themselves), a document's id, a line of a diff. */
const OPEN_PARAM = /^(?:[?&#](?:state|nonce|client_id|code_challenge|user_code|id|v|list)=|#diff-)/i;

/** The whole text with each key of no known format given to `mark`, which says what stands in its place. */
export function markUnknownKeys(s: string, mark: (key: string) => string): string {
  let out = s.replace(HEADER, (m, head: string, v: string) => (/^(?:bearer|basic|token|digest)$|^[<$]/i.test(v) ? m : head + mark(v)));
  // An address: ids in its path are places, not keys, except a web hook's. What follows ? and # is read like any word, but for what an address says in the open.
  out = out.replace(/\b(?:[a-z][a-z0-9+.-]*:\/\/|(?:[a-z0-9-]+\.)+[a-z]{2,8}\/)[^\s"'`<>，。）)\]]*/gi, (url) => {
    const at = url.search(/[?#]/);
    const path = at < 0 ? url : url.slice(0, at);
    const hook = /\bhooks?\b|webhook|\/bot\d+:/i.test(path);
    const words = (t: string) => t.replace(/[A-Za-z0-9_.~+-]{16,}/g, (w) => (randomKey(w) ? mark(w) : w));
    const after = (t: string) => t.split(/(?=[?&#])/).map((x) => (OPEN_PARAM.test(x) ? x : words(x))).join("");
    return `\uE002${(hook ? words(path) : path) + (at < 0 ? "" : after(url.slice(at)))}\uE003`;
  });
  // Outside the addresses: by looks, then by what stands beside.
  return out
    .split(/(\uE002[^\uE003]*\uE003)/)
    .map((p) => (p.startsWith("\uE002") ? p.slice(1, -1) : beside(looks(p, mark), mark)))
    .join("");
}

function looks(s: string, mark: (key: string) => string): string {
  return s.replace(/[A-Za-z0-9][A-Za-z0-9_.~+/=-]{18,}/g, (w) => {
    const t = w.replace(/[.]+$/, "");
    const rest = w.slice(t.length);
    if (!t.includes("/")) return randomKey(t) ? mark(t) + rest : w;
    // Base64 has "/" in it, and so has a path: a path's parts are read one by one.
    if (!/[.~-]/.test(t) && t.length >= 32 && random(t, 32) && t.split("/").every((p) => wordShare(p) < 0.6 || p.length < 4)) return mark(t) + rest;
    return t.split("/").map((p) => (randomKey(p) ? mark(p) : p)).join("/") + rest;
  });
}

/** What stands beside a word for a key: the first word after it that is no name, or the one right before it. */
function beside(s: string, mark: (key: string) => string): string {
  const cuts: { at: number; end: number }[] = [];
  const take = (at: number, v: string) => {
    if (!cuts.some((c) => at < c.end && at + v.length > c.at)) cuts.push({ at, end: at + v.length });
  };
  for (const m of s.matchAll(KEY_WORD)) {
    const end = m.index + m[0].length;
    const near = s.slice(end, end + 200);
    const pass = PASS_WORD.test(m[0]);
    for (const v of near.matchAll(VALUE)) {
      if (v.index > 30 || NAMES.test(near.slice(0, v.index))) break;
      const t = pass ? v[0].replace(/^[=:]+|[.:]+$/g, "") : bare(v[0]);
      const at = end + v.index + v[0].indexOf(t);
      // "密码是hunter22": the connective is written against it.
      const own = t.replace(/^(?:是|为|改成|换成)/, "");
      if (/[\u3400-\u9fff]/.test(own) ) continue;
      const said = /^\s*(?:是|为|is|are|was|改成|换成|to)?\s*["'“‘「`]?\s*(?:[:：=]|是|为|is|改成|换成)?\s*["'“‘「`]?\s*$/i.test(near.slice(0, v.index) + t.slice(0, t.length - own.length));
      // A bare hash or an id near the word is what they talk about; said to be the key, it is the key.
      if ((odd(own) && (said || !(/^[0-9a-f-]+$/i.test(own) || ULID.test(own)))) || (pass && said && own.length >= 6 && /[\d!@#$%^&*]/.test(own) && !own.includes("/") && !EXT.test(own))) {
        take(at + t.length - own.length, own);
        break;
      }
    }
    const before = /([^\s"'`“”‘’「」，。；：、,;<>()（）\[\]{}\uE000-\uE003]{12,})["'`”’」]?\s*(?:(?:这个|这串)?(?:就)?是|is|was|,|，)?\s*(?:my|the|our|your|an?|我的|我|新的|你要的|那个|这个|the new)?\s*$/i.exec(s.slice(Math.max(0, m.index - 220), m.index));
    if (before) {
      const own = bare(before[1]!);
      if (!/[\u3400-\u9fff]/.test(own) && odd(own)) take(m.index - before[0].length + before[0].indexOf(own), own);
    }
  }
  let out = s;
  for (const c of cuts.sort((a, b) => b.at - a.at)) out = out.slice(0, c.at) + mark(out.slice(c.at, c.end)) + out.slice(c.end);
  return out;
}

const ASKS = /(?:发|贴|粘贴|填|输|给|提供|告诉|写|paste|enter|type|give|send|provide|fill|share|what(?:'s| is| are)|need|是什么|是多少|多少|哪个)/i;
/** "Shall I give Ann the key?" asks for a yes, and what they answer is a rule or a permission, no key. */
const YES_NO = /吗|么[?？]|是否|要不要|能不能|可不可以|^\s*(?:shall|should|may|can|could|do|does|did|is|are|was|has|have|will|would) (?:i|we|it|they|he|she|the|this|that|ann|there)\b/i;
const HAND_OVER = /粘贴|贴|输入|填|\b(?:paste|enter|type|fill)\b/i;
/** Whether a card asked for a key, a password or a code itself: what they typed on it is one, whatever it looks like. */
export function asksForKey(question: string): boolean {
  if (!/\b(?:connect|one-time|verification|sign-?in|login) code\b|验证码|连接码|配对码/i.test(question) && !(HAS_KEY_WORD.test(question) && ASKS.test(question))) return false;
  return !YES_NO.test(question) || HAND_OVER.test(question);
}
