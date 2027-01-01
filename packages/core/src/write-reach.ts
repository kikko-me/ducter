// D1301 (#1054): what code can tell of a write whose service says nothing about who sees it.
// "Nobody declared it" is not "it reaches people": a page added to the person's own notes is the
// common case. So such a write is `unsaid`, and the person may allow it, unless anything here shows
// it reaches people or takes something away. Deny by default: a name, a schema or an input that names
// a recipient, sharing, publishing or visibility counts as reaching people, and an action whose input
// nobody can read counts too. Words for what things are, never a list of products.
import { createHash } from "node:crypto";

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

const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

/** In an action's name: it reaches someone, or changes who can see or do what. */
const REACHING = set(`
  send sends reply forward post posts message messages mail email emails text sms tweet dm chat comment comments discuss
  share shares shared sharing unshare invite invites invitation publish publishes published unpublish notify notification notifications
  announce broadcast follow unfollow subscribe unsubscribe subscriber like react reaction vote rsvp respond accept decline request
  submit approve reject review reviewer assign assignee mention permission permissions access role roles member members membership
  collaborator collaborators visibility public grant revoke transfer move merge release deploy call ring dial join leave kick ban
  user users people person contact contacts recipient recipients audience campaign newsletter webhook webhooks transition
`);
/** In an action's name: it runs whatever it is given, so its name says nothing of what it does. */
const ANYTHING = set("request execute exec run query sql graphql raw proxy api script eval invoke command shell http fetch batch bulk");
/** In an action's name: it takes something away or replaces it. */
const REMOVING = set("delete deletes remove removes destroy purge erase clear wipe drop empty reset overwrite replace trash archive truncate prune discard cancel revert restore uninstall disconnect close");
/** In an action's name or its input: paying, signing in, secrets (D61 GQ5). */
const FLOOR = set("pay payment payments charge purchase buy checkout refund withdraw payout password passwords credential credentials secret secrets login signin logout oauth authorize apikey token tokens");
/** A field that names who gets it, who may see it, or who is told. */
const PEOPLE_FIELD = set(`
  to cc bcc recipient recipients notify notifies notification notifications invite invites invitee invitees attendee attendees guest guests
  share shared sharing shares publish published publishing public visibility permission permissions role roles access acl audience
  mention mentions assignee assignees assigned subscriber subscribers follower followers member members collaborator collaborators
  email emails mail phone sms channel webhook callback broadcast reviewer reviewers watcher watchers privacy private people person owner owners user users
  discoverable anyone everyone external
`);
/** Inside an item's own fields, whose names are the person's: only what the service itself acts on. */
const PEOPLE_INSIDE = set("people person user users mention mentions assignee assignees invite invites notify share");
/** In a description: it says itself that others hear of it. */
const PEOPLE_SAID = /\b(notif(y|ies|ied|ication|ications)|e-?mails?|invit(e|es|ing|ation|ations)|publish(es|ed)?|broadcasts?|recipients?|subscribers?|publicly|shar(e|es|ed|ing) (it|them|with|to)|visible to|sends?)\b/i;
/** A field that takes something away when it is set. */
const REMOVING_FIELD = set("archived archive trash trashed delete deleted remove removed erase clear purge wipe replace overwrite truncate");

/** What an item holds, apart from where it goes: its keys are the person's own. */
const INSIDE = new Set(["properties", "children", "blocks", "rich_text", "richtext"]);
const DEPTH = 8;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Every field a schema names, with whether it sits inside an item's own content. */
function schemaFields(schema: unknown, inside = false, depth = 0, out: { key: string; inside: boolean }[] = []): { key: string; inside: boolean }[] {
  if (!isObj(schema) || depth > DEPTH) return out;
  if (isObj(schema.properties))
    for (const [key, v] of Object.entries(schema.properties)) {
      out.push({ key, inside });
      schemaFields(v, inside || INSIDE.has(key.toLowerCase()), depth + 1, out);
    }
  for (const k of ["items", "additionalProperties", "not"]) schemaFields(schema[k], inside, depth + 1, out);
  for (const k of ["oneOf", "anyOf", "allOf", "prefixItems"]) if (Array.isArray(schema[k])) for (const x of schema[k] as unknown[]) schemaFields(x, inside, depth + 1, out);
  for (const k of ["$defs", "definitions"]) if (isObj(schema[k])) for (const x of Object.values(schema[k] as Obj)) schemaFields(x, inside, depth + 1, out);
  return out;
}

const peopleField = (key: string, inside: boolean) => wordsOf(key).some((w) => (inside ? PEOPLE_INSIDE : PEOPLE_FIELD).has(w) || (!inside && FLOOR.has(w)));

/**
 * Whether a write its service says nothing about may be `unsaid`: nothing in its name, its
 * description or its input's schema shows that it reaches people, runs anything it is given, or takes
 * something away. No schema to read: nobody can tell, so no.
 */
export function mayBeUnsaid(m: { action: string; title?: string; description?: string; schema?: unknown }): boolean {
  const name = [...wordsOf(m.action.replace(/^[a-z0-9_-]+\./i, "")), ...wordsOf(m.title ?? "")];
  if (!name.length || name.some((w) => REACHING.has(w) || ANYTHING.has(w) || REMOVING.has(w) || FLOOR.has(w))) return false;
  if (PEOPLE_SAID.test(m.description ?? "")) return false;
  if (!isObj(m.schema) || !isObj(m.schema.properties) || !Object.keys(m.schema.properties).length) return false;
  return !schemaFields(m.schema).some((f) => peopleField(f.key, f.inside));
}

/** Whether this very input names someone, mentions someone, or takes something away, whatever its schema said. */
export function reachesByInput(input: unknown): boolean {
  const walk = (v: unknown, inside: boolean, names: boolean, depth: number): boolean => {
    if (depth > DEPTH) return true; // too deep to read: can't tell
    if (typeof v === "string") return /(^|[\s([{>,;:，。：；、（])@[\p{L}\p{N}_{[(<]|<[@!]|\[@|<mention/iu.test(v);
    if (Array.isArray(v)) return v.some((x) => walk(x, inside, false, depth + 1));
    if (!isObj(v)) return false;
    return Object.entries(v).some(([k, x]) => {
      if (x === undefined || x === null || x === "" || (Array.isArray(x) && !x.length)) return false;
      // `names`: these keys are the person's own names for an item's fields.
      if (!names && x !== false && (peopleField(k, inside) || wordsOf(k).some((w) => REMOVING_FIELD.has(w)))) return true;
      const into = INSIDE.has(k.toLowerCase());
      return walk(x, inside || into, k.toLowerCase() === "properties", depth + 1);
    });
  };
  return walk(input, false, false, 0);
}

/** What holds other things: a page, a database, a folder, a list. */
const CONTAINERS = set(`
  parent page database db source datasource folder directory dir drive block list project board calendar sheet spreadsheet worksheet doc document
  table base notebook collection section album playlist workspace space team group repo repository bucket vault notebook container destination
  location target path topic category column lane epic milestone account site store queue stream feed
`);
/** What a container's field ends in when it says which one. */
const WHICH = set("id ids name key path slug uuid guid ref url uri gid number");
const idLike = (v: unknown): v is string | number => (typeof v === "string" && !!v.trim() && v.length <= 400) || typeof v === "number";
/** The same id written two ways (Notion's with and without dashes) is one. */
const plainId = (v: string | number): string => {
  const s = String(v).trim();
  const bare = s.replace(/-/g, "");
  return /^[0-9a-f]{32}$/i.test(bare) ? bare.toLowerCase() : s;
};

/**
 * Where a write goes, read from its own input: every container it names (a parent page, a
 * database, a folder), each as its id. Empty: it names none. What the item itself holds is not read.
 */
export function placeOf(input: unknown): string[] {
  const out = new Set<string>();
  const walk = (v: unknown, holder: boolean, depth: number) => {
    if (depth > DEPTH) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, holder, depth + 1));
    if (!isObj(v)) return;
    for (const [k, x] of Object.entries(v)) {
      const key = k.toLowerCase();
      if (INSIDE.has(key)) continue;
      const ws = wordsOf(k);
      const tail = ws.at(-1) ?? "";
      const names = CONTAINERS.has(tail) || (WHICH.has(tail) && ws.slice(0, -1).some((w) => CONTAINERS.has(w)));
      const which = holder && WHICH.has(tail);
      if (names || which) {
        if (idLike(x)) out.add(plainId(x));
        else if (Array.isArray(x)) for (const y of x) if (idLike(y)) out.add(plainId(y));
      }
      walk(x, names, depth + 1);
    }
  };
  walk(input, false, 0);
  return [...out].sort();
}

/** The whole answer of a look is names: short ones, not many, and the service's own ids, dates and switches. */
const NAME_MAX = 80;
const NAMES_MAX = 200;
const NAMES_CHARS = 4_000;
const token = (s: string) => /^[\x21-\x7e]{0,64}$/.test(s) || (/^https?:\/\/[\x21-\x7e]+$/.test(s) && s.length <= 300);

/**
 * Whether what a look returned is only names (page titles, ids, dates), measured, never read
 * for meaning. Anything longer may be someone's words, and words from outside can ask for a write.
 */
export function namesOnly(data: unknown): boolean {
  const seen = new Set<string>();
  let chars = 0;
  const take = (s: string): boolean => {
    const t = s.trim();
    if (token(t) || seen.has(t)) return true;
    if (t.length > NAME_MAX || /\n/.test(t)) return false;
    seen.add(t);
    chars += t.length;
    return seen.size <= NAMES_MAX && chars <= NAMES_CHARS;
  };
  const walk = (v: unknown, depth: number): boolean => {
    if (depth > 24) return false;
    if (typeof v === "string") return take(v);
    if (Array.isArray(v)) return v.every((x) => walk(x, depth + 1));
    if (isObj(v)) return Object.entries(v).every(([k, x]) => take(k) && walk(x, depth + 1));
    return true;
  };
  return walk(data, 0);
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
