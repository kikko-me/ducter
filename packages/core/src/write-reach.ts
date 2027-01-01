// D1301 (#1054): what code can tell of a write whose service says nothing about who sees it.
// "Nobody declared it" is not "it reaches people": a page added to the person's own notes is the
// common case. So such a write is `unsaid`, and the person may allow it, in the smallest way there is:
// this same call, with other words in it (`shapeOf`, `sameCall`). What may be offered at all is a screen
// that fails closed: every field must be one it knows, every name and description one it can read.
// Words for what things are, never a list of products.
import { createHash } from "node:crypto";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
const DEPTH = 12;

/** camelCase, dots, dashes and snake_case as plain lower-case words: shareWith, share_with → share, with. */
export const wordsOf = (s: string): string[] =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** An action's id with its words apart, for the patterns that read separators (deletePage → delete_Page). */
export const apart = (action: string): string => action.replace(/([a-z0-9])([A-Z])/g, "$1_$2");

/** What the person writes: the one thing that may differ from the call they saw. */
const TEXTS = set("text body content markdown");
const NAMES = set("title name");
/** Lists of what an item says: how many there are is part of the words. */
const LISTS = set("children blocks rich_text richtext title");
/** What an item looks like: never where it goes. */
const LOOKS = set("icon cover");
/** Whose keys are the person's own names (a database's columns). */
const OWN_KEYS = set("properties fields");
/** What holds other things, and how a field says which one. */
const CONTAINERS = set(`
  parent page database db source datasource folder directory dir drive block list project board calendar sheet spreadsheet worksheet tab doc document
  table base notebook collection section album playlist workspace repo repository vault container destination location target path category column
  lane epic milestone
`);
const WHICH = set("id ids key path slug uuid guid ref url uri gid");
/** Every other field word the screen knows, none of which reaches anyone. */
const PLAIN = set(`
  ${[...TEXTS, ...NAMES, ...LISTS, ...OWN_KEYS].join(" ")} rich connection type icon cover color emoji template position before after index order
  issue wiki record card file note item entry task event row date start end day time timezone tag tags label labels language width height size number value values data object
`);
/** What a typed value is made of, inside an item (a column's kind, a paragraph's marks). */
const INSIDE = set(`
  select multi_select status checkbox relation link annotations bold italic strikethrough underline code heading_1 heading_2 heading_3 paragraph
  bulleted_list_item numbered_list_item to_do checked quote callout divider toggle caption equation expression table_row cells bookmark image external plain_text href
`);
/** An action that adds: only that may be allowed. One that changes what is there can empty it, or pick another thing by its words. */
const ADDS = set("add append create insert new");
/** In a name: it may change what is there, find what it writes to, or read its own words for more than words. */
const CHANGES = /^(updat|edit|set$|modif|chang|patch|put$|upsert|renam|sync|import|find$|get$|ensure|or$|quick|smart|natural|nlp?$|pars)/;
/** In a name or a description: someone hears of it or sees it, something is taken away, or it pays, signs in, or runs what it is given. */
const TELLS =
  /^(send|sent|repl(y|ies)|forward|posts?$|posted|message|messag|mail|email|sms|tweet|dm|chat|comment|discuss|shar(e|es|ed|ing)$|invit|publish|unpublish|notif|announc|broadcast|follow|subscri|invoic|donat|live$|website|watcher|mention|react|assign|review|approv|submit|permission|access|roles?$|member|collaborat|visib|public|everyone|anyone|audience|campaign|newsletter|webhook|contact|recipient|participant|attendee|guest|delet|remov|eras|destroy|purg|clear|wip(e|es|ed|ing)$|trash|archiv|replac|overwrit|upsert|pars(e|es|ed|ing)$|truncat|discard|revert|reset|cancel|permanent|irrevers|recover|pays?$|paying|paid|payment|purchas|charg|checkout|refund|withdraw|password|credential|secret|login|signin|oauth|authoriz|token|merg|deploy|releas|transfer|mov(e|es|ed|ing)$|execut|sql$|graphql|command|shell|script$|batch|bulk)/;
/** A name alone: whom it is about, a raw door, or something that costs or goes public. */
const TELLS_NAME = /^(users?|person|people|query|request|run|raw|proxy|api|http|orders?|ads?|adverts?|bids?|bets?|trades?|domains?|bookings?|listings?|story|stories|blogs?)$/;

/** What a call needs to sign in with, said in a description as just that: nothing it tells anyone. */
const KEY = "(?:(?:an?|the|your) )?(?:(?:public|internal) (?:connection|integration)|(?:personal )?access token)";
const NEEDS = new RegExp(`\\b(?:needs?|requires?|using|with) ${KEY}(?:,? (?:or|and) ${KEY})*\\b(?!['’])`, "gi");

/** Letters the screen's words aren't written in: it can't read them. */
const foreign = (s: string) => /[^\p{ASCII}]/u.test(s.replace(/[^\p{L}]/gu, ""));
/** What the catalog says of an action or a field, read for anyone told or anything taken away. */
const tells = (said: unknown): boolean => typeof said === "string" && (foreign(said) || wordsOf(said.replace(NEEDS, " ")).some((w) => TELLS.test(w)));
const knownField = (key: string, inside = false): boolean => {
  if (foreign(key)) return false;
  if (inside && INSIDE.has(key.toLowerCase())) return true;
  const ws = wordsOf(key);
  const known = (w: string) => PLAIN.has(w) || CONTAINERS.has(w) || WHICH.has(w);
  return ws.length > 0 && ws.every((w) => known(w) || known(w.replace(/s$/, "")));
};

/** JSON Schema words that hold no field of their own, and those walked for theirs. Any other word: the schema isn't read. */
const SAYS = set("type description title required enum const default examples example format pattern minLength maxLength minimum maximum exclusiveMinimum exclusiveMaximum multipleOf minItems maxItems uniqueItems minProperties maxProperties nullable deprecated $schema $id $comment");
const readable = (schema: unknown, depth = 0): boolean => {
  if (typeof schema === "boolean" || schema === undefined) return true;
  if (!isObj(schema) || depth > DEPTH) return false;
  return Object.entries(schema).every(([k, v]) => {
    if (SAYS.has(k)) return !["description", "title", "$comment"].includes(k) || !tells(v);
    if (k === "properties") return isObj(v) && Object.entries(v).every(([f, x]) => knownField(f) && readable(x, depth + 1));
    if (k === "items" || k === "additionalProperties") return (Array.isArray(v) ? v : [v]).every((x) => readable(x, depth + 1));
    if (["oneOf", "anyOf", "allOf", "prefixItems"].includes(k)) return Array.isArray(v) && v.every((x) => readable(x, depth + 1));
    return false;
  });
};

/**
 * Whether a write its service says nothing about may be `unsaid`: its name says it adds something and
 * nothing more, nothing in its name or in any description tells anyone or takes anything away, and every
 * field of its input is one the screen knows. What it can't read is a no.
 */
export function mayBeUnsaid(m: { action: string; title?: string; description?: string; schema?: unknown }): boolean {
  const name = `${m.action.replace(/^[a-z0-9_-]+\./i, "")} ${m.title ?? ""}`;
  const ws = wordsOf(name);
  if (foreign(name) || tells(m.description) || !ws.some((w) => ADDS.has(w)) || ws.some((w) => TELLS.test(w) || TELLS_NAME.test(w) || CHANGES.test(w))) return false;
  return isObj(m.schema) && isObj(m.schema.properties) && !!Object.keys(m.schema.properties).length && readable(m.schema);
}

/** As a service may read it: one form for each sign, and none that can't be seen. */
const bare = (s: string) => s.normalize("NFKC").replace(/\p{Cf}/gu, "");
/** Someone named in the words: an @ that isn't an address or on its own, and the ways services write one. */
const MENTION = /@(?=\S)|\[~|<(!|at\b|mention|user)/i;
const ADDRESS = /[\w.+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+/gi;

/** Whether this very input holds a field the screen doesn't know, or mentions someone, whatever its schema said. */
export function reachesByInput(input: unknown): boolean {
  const walk = (v: unknown, inside: boolean, own: boolean, depth: number): boolean => {
    if (depth > DEPTH) return true; // too deep to read: can't tell
    if (typeof v === "string") return MENTION.test(bare(v).replace(ADDRESS, ""));
    if (Array.isArray(v)) return v.some((x) => walk(x, inside, false, depth + 1));
    if (!isObj(v)) return false;
    return Object.entries(v).some(([k, x]) => {
      // `own`: the person's own names for an item's fields; one with a bare value may still be the service's.
      if (own ? !isObj(x) && wordsOf(k).some((w) => TELLS.test(w)) : !knownField(k, inside)) return true;
      const key = k.toLowerCase();
      return walk(x, inside || own || LISTS.has(key) || OWN_KEYS.has(key), OWN_KEYS.has(key), depth + 1);
    });
  };
  return walk(input, false, false, 0);
}

/** The same id written two ways (Notion's with and without dashes) is one. */
const plainId = (v: string | number): string => {
  const s = String(v).trim();
  const bare = s.replace(/-/g, "");
  return /^[0-9a-f]{32}$/i.test(bare) ? bare.toLowerCase() : s;
};

/** Where a write goes, read from its own input: every field that says which thing, but for what the item itself holds. */
export function placeOf(input: unknown): string[] {
  const out = new Set<string>();
  const walk = (v: unknown, holds: boolean, depth: number) => {
    if (depth > DEPTH) return;
    if ((typeof v === "string" && v.trim()) || typeof v === "number") return void (holds && out.add(plainId(v)));
    if (Array.isArray(v)) return v.forEach((x) => walk(x, holds, depth + 1));
    if (!isObj(v)) return;
    for (const [k, x] of Object.entries(v)) {
      const key = k.toLowerCase();
      if (OWN_KEYS.has(key) || LISTS.has(key) || LOOKS.has(key) || (key === "type" && typeof x === "string")) continue;
      const last = wordsOf(k).at(-1) ?? "";
      walk(x, holds || CONTAINERS.has(last) || WHICH.has(last) || /.id$/.test(last), depth + 1);
    }
  };
  walk(input, false, 0);
  return [...out].sort();
}

/** Whether its place is said by an id. Without one, its title may be what picks the thing it goes to. */
const byId = (v: unknown, depth = 0): boolean =>
  depth <= DEPTH &&
  (Array.isArray(v)
    ? v.some((x) => byId(x, depth + 1))
    : isObj(v) &&
      Object.entries(v).some(([k, x]) => {
        const key = k.toLowerCase();
        if (OWN_KEYS.has(key) || LISTS.has(key) || LOOKS.has(key)) return false;
        return (/id$/.test(wordsOf(k).at(-1) ?? "") && (typeof x === "string" ? !!x.trim() : typeof x === "number")) || byId(x, depth + 1);
      }));

/** One call with its own words taken out: 0 plain words, w words with more in them (by their mark), v a value, o an object, l a list, b a list that is part of the words (each kind of item once). */
type Shape = 0 | { w: string } | { v: unknown } | { o: Record<string, Shape> } | { l: Shape[] } | { b: Shape[] };
const SHAPE_MAX = 4_000;
/** A list longer than this isn't plain to see on a card. */
const LIST_MAX = 20;
/** Nor are more words than this. */
const WORDS_MAX = 20_000;

const fieldOf = (schema: unknown, key: string): Obj[] => {
  if (!isObj(schema)) return [];
  const here = isObj(schema.properties) && Object.hasOwn(schema.properties, key) && isObj(schema.properties[key]) ? [schema.properties[key] as Obj] : [];
  return [...here, ...["oneOf", "anyOf", "allOf"].flatMap((k) => (Array.isArray(schema[k]) ? (schema[k] as unknown[]).flatMap((x) => fieldOf(x, key)) : []))];
};
/** The catalog lets any words stand there: no fixed choices, no value of its own when it is left out. */
const freeText = (fs: Obj[]) => fs.every((f) => !["enum", "const", "default", "format", "pattern", "$ref"].some((k) => k in f) && !(Array.isArray(f.oneOf) || Array.isArray(f.anyOf) || Array.isArray(f.allOf)));
/**
 * Plain writing: letters, punctuation, line breaks, lists, headings. Anything a service could read as more
 * than that (a formula, a command, front matter, a mention, a tag, a template, a link, code, JSON, an id) isn't.
 */
const plain = (v: string): boolean => {
  const t = bare(v);
  if (/[@`{}|\\\p{Co}\p{Cn}]|[^\P{Cc}\n\r\t]/u.test(t) || /^\s*(?:(?:[-*]|\d+[.)])\s+)*(=|\+|\/|-(?![\s\d]))|[\t,;]\s*[=+]|\s\/\p{L}/mu.test(t)) return false;
  if (/<[^\s\d]|&#?\w+;|\[\[|\]\s*[(:[]|!\[/.test(t) || /^\s*[["]/.test(t)) return false;
  if (/[a-z][\w+.-]*:\/\/|\b(mailto|tel|sms|data|javascript|file):|[\w-]\.[a-z]{2,}/i.test(t)) return false;
  return !(/^\s*[0-9a-f-]{16,}\s*$/i.test(t) && /\d/.test(t));
};

const shape = (v: unknown, schema: unknown, key: string, at: { words: boolean; own: boolean; fixed: boolean; named: boolean }, depth: number): Shape | undefined => {
  if (depth > DEPTH) return;
  if (typeof v === "string") return !at.words ? { v: plainId(v) } : plain(v) ? 0 : { w: formOf(v) };
  if (Array.isArray(v)) {
    if (v.length > LIST_MAX) return;
    const items = isObj(schema) ? schema.items : undefined;
    const xs = v.map((x) => shape(x, items, key, { ...at, words: at.words && freeText(isObj(items) ? [items] : []) }, depth + 1));
    if (xs.some((x) => x === undefined)) return;
    if (!LISTS.has(key)) return { l: xs as Shape[] };
    return { b: [...new Map((xs as Shape[]).map((x) => [JSON.stringify(x), x])).values()] };
  }
  if (!isObj(v)) return { v: v ?? null };
  const o: Record<string, Shape> = Object.create(null);
  for (const k of Object.keys(v).sort()) {
    const low = k.toLowerCase();
    const fs = fieldOf(schema, k);
    const name = NAMES.has(low) && (depth === 0 || at.own);
    // What says where it goes holds no words; nor does a title when no id says where.
    const fixed = at.fixed || (!at.own && !LISTS.has(low) && CONTAINERS.has(wordsOf(k).at(-1) ?? "")) || (NAMES.has(low) && !at.named);
    // A name stands at the top, or as a column of the person's own; deeper, a name picks something (a status, a tag).
    const words = !fixed && freeText(fs) && (TEXTS.has(low) || name);
    const x = shape(v[k], fs[0], low, { words, own: OWN_KEYS.has(low), fixed, named: at.named }, depth + 1);
    if (x === undefined) return;
    o[k] = x;
  }
  return { o };
};

const lengthOf = (v: unknown, depth = 0): number => (typeof v === "string" ? v.length : depth > DEPTH || !v || typeof v !== "object" ? 0 : Object.values(v).reduce((n: number, x) => n + lengthOf(x, depth + 1), 0));
/** The call as the person saw it on its card, without its words. Undefined: too much of it to keep, so it is asked each time. */
export function shapeOf(input: unknown, schema?: unknown): string | undefined {
  const x = isObj(input) && lengthOf(input) <= WORDS_MAX ? shape(input, schema, "", { words: false, own: false, fixed: false, named: byId(input) }, 0) : undefined;
  const s = x === undefined ? undefined : JSON.stringify(x);
  return s && s.length <= SHAPE_MAX ? s : undefined;
}

/** All of it is the item's own words: it may be left out. */
const onlyWords = (x: Shape): boolean => x === 0 || "w" in x || "b" in x || ("o" in x && Object.values(x.o).every(onlyWords)) || ("l" in x && x.l.every(onlyWords));
const fits = (was: Shape, now: Shape): boolean => {
  if (was === 0) return now === 0;
  if ("w" in was) return now === 0 || ("w" in now && was.w === now.w); // as they saw it, or plainer
  if (now === 0) return false;
  if ("v" in was) return "v" in now && was.v === now.v;
  if ("l" in was) return "l" in now && was.l.length === now.l.length && was.l.every((x, i) => fits(x, now.l[i]!));
  if ("b" in was) return "b" in now && now.b.every((x) => was.b.some((y) => fits(y, x)));
  return "o" in now && Object.keys(now.o).every((k) => Object.hasOwn(was.o, k) && fits(was.o[k]!, now.o[k]!)) && Object.entries(was.o).every(([k, x]) => Object.hasOwn(now.o, k) || onlyWords(x));
};
/** Whether a call is one they let go, with other words in it: the same fields or fewer words, every other value the same. */
export const sameCall = (was: string, now: string): boolean => fits(JSON.parse(was) as Shape, JSON.parse(now) as Shape);

/** How many things one call writes: its longest list of things, what each says aside. */
export function itemsIn(input: unknown): number {
  let most = 1;
  const walk = (v: unknown) => {
    if (Array.isArray(v)) (most = Math.max(most, v.filter(isObj).length)), v.forEach(walk);
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) if (!LISTS.has(k.toLowerCase())) walk(x);
  };
  walk(input);
  return most;
}

/** The catalog's words for an action, as one mark: when they change, what was allowed was another action. */
export const formOf = (...of: unknown[]): string => createHash("sha256").update(JSON.stringify(of.map((x) => x ?? null))).digest("hex").slice(0, 16);

/** An action that finds things by name, rather than opens one. */
export const looksUp = (action: string): boolean => wordsOf(action.replace(/^[a-z0-9_-]+\./i, "")).some((w) => ["search", "list", "find", "query", "lookup"].includes(w));

/** A name is short (a wide character says about three times as much), and there aren't many. */
const NAME_MAX = 80;
const NAMES_CHARS = 4_000;
/** The service's own values (ids, links, dates), and its plain words (page, title, default), each counted once. */
const VALUES_CHARS = 40_000;
const WORDS_CHARS = 1_500;
const weight = (s: string) => [...s].reduce((n, c) => n + (c.codePointAt(0)! > 0x2e7f ? 3 : 1), 0);

/**
 * Whether what came back is only names, measured, never read for meaning: the titles of things that have
 * an id, and the service's own ids, links and dates. Anything else may be someone's words, and words from
 * outside can ask for a write.
 */
export function namesOnly(data: unknown): boolean {
  const seen = new Set<string>();
  let names = 0, values = 0, words = 0;
  const take = (s: string, name: boolean): boolean => {
    const t = s.trim();
    if (!t || seen.has(t)) return true;
    seen.add(t);
    if (name && !/^https?:/.test(t)) return weight(t) <= NAME_MAX && !/\n/.test(t) && (names += weight(t)) <= NAMES_CHARS;
    if (/^[\p{Extended_Pictographic}\p{Emoji_Component}]{1,16}$/u.test(t)) return true; // a page's icon
    if (!/^[\x21-\x7e]+$/.test(t) || t.length > (/^https?:\/\//.test(t) ? 400 : 64)) return false;
    return /\d/.test(t) ? (values += t.length) <= VALUES_CHARS : (words += t.length) <= WORDS_CHARS;
  };
  // `keys`: an item's own columns are names too.
  const walk = (v: unknown, name: boolean, item: boolean, listed: boolean, depth: number, keys = false): boolean => {
    if (depth > 24) return false;
    if (typeof v === "string") return (name || !listed) && take(v, name);
    if (Array.isArray(v)) return v.every((x) => walk(x, name, item, true, depth + 1));
    if (!isObj(v)) return true;
    const held = item || ((typeof v.id === "string" || typeof v.id === "number") && v.id !== "");
    return Object.entries(v).every(([k, x]) => take(k, keys) && walk(x, name || (held && ["title", "name", "displayname"].includes(k.toLowerCase())), held, false, depth + 1, held && OWN_KEYS.has(k.toLowerCase())));
  };
  return walk(data, false, false, false, 0);
}

const idLike = (v: unknown): v is string | number => (typeof v === "string" && !!v.trim() && v.length <= 400) || typeof v === "number";

/** What a write's answer says it made: its ids, and none of its words. */
export function idsIn(data: unknown): string[] {
  const out = new Set<string>();
  const walk = (v: unknown, depth: number) => {
    if (depth > 6 || !v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      if (/(request|trace|execution|correlation|session|span|log)_?id$/i.test(k)) continue;
      if (/(^|[_a-z])id$/i.test(k) && idLike(x) && /^(?=.*\d)([a-z0-9]{1,64}|[0-9a-f-]{32,36})$/i.test(String(x))) out.add(String(x));
      else walk(x, depth + 1);
    }
  };
  walk(data, 0);
  return [...out].slice(0, 5);
}

/** What a look says a thing is called, by its id: so a card names the page, from the service's own answer. */
export function namesById(data: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const textOf = (v: unknown, depth = 0): string | undefined => {
    if (typeof v === "string") return v || undefined;
    if (depth > 4) return;
    if (Array.isArray(v)) return v.map((x) => textOf(x, depth + 1) ?? "").join("") || undefined;
    if (isObj(v)) return textOf(v.plain_text, depth + 1) ?? textOf(v.content, depth + 1) ?? textOf(v.title, depth + 1) ?? (isObj(v.text) ? textOf(v.text, depth + 1) : undefined);
  };
  const walk = (v: unknown, depth: number) => {
    if (depth > 12) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (!isObj(v)) return;
    if (idLike(v.id)) {
      const titled = isObj(v.properties) ? Object.values(v.properties).find((p) => isObj(p) && Array.isArray(p.title)) : undefined;
      const name = [v.title, v.name, v.displayName, titled].map((x) => textOf(x)?.trim()).find(Boolean);
      if (name) out.set(plainId(v.id), [...name.replace(/\s+/g, " ")].slice(0, 60).join(""));
    }
    for (const x of Object.values(v)) walk(x, depth + 1);
  };
  walk(data, 0);
  return out;
}

/** An account as an opaque word that changes when the account behind it does; never the address itself. */
export const whoWord = (...of: (string | undefined)[]): string => createHash("sha256").update(of.map((x) => x ?? "").join("\n")).digest("hex").slice(0, 16);
