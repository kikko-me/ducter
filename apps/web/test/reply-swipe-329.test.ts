// Issue #329 (HamsteRider-m): swipe left to reply, and replying to the task cards under a message.
// The swipe's rules are pure (swipe.ts) and tested here number by number; the listener that applies
// them, the per-card targets and the pebble are checked in the source and the stylesheet (the real
// gesture is walked in headless Chrome with touch for the shots, shot-issue329.ts).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ARM, armedAfter, begin, EDGE, GIVE_UP, inSidewaysScroll, markLeft, MAX, MOVES_ALONE, offset, progress, START, startsAt, travel } from "../src/swipe.ts";

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const css = readFileSync(new URL("../static/app.css", import.meta.url), "utf8");
const reply = src("reply.tsx");
const gestures = reply.slice(reply.indexOf("export function useReplyGestures"), reply.indexOf("/** D254: the words a message gets"));

describe("the swipe follows the finger either way, with D236's physics", () => {
  test("the numbers are D236's: start 14, arm 56, clay at 0.28 up to 96, give up at 10, edges 28", () => {
    expect([START, ARM, MAX, GIVE_UP, EDGE]).toEqual([14, 56, 96, 10, 28]);
  });
  test("left and right both begin a swipe past START; a vertical move first is a scroll", () => {
    expect(begin(-START + 1, 0)).toBe("wait");
    expect(begin(-START, 2)).toBe("left");
    expect(begin(START, -2)).toBe("right");
    expect(begin(-30, GIVE_UP + 1)).toBe("scroll");
    expect(begin(4, -GIVE_UP - 1)).toBe("scroll");
    // A held link (or a press where no swipe may start) lets any sideways move go to the system.
    expect(begin(-GIVE_UP - 1, 0, true)).toBe("scroll");
    expect(begin(GIVE_UP - 1, 0, true)).toBe("wait");
  });
  test("1:1 to ARM, then like clay, never past 96; the sign is the side", () => {
    expect(offset(20, "left")).toBe(-20);
    expect(offset(20, "right")).toBe(20);
    expect(offset(ARM, "left")).toBe(-ARM);
    expect(offset(ARM + 50, "left")).toBeCloseTo(-(ARM + 50 * 0.28));
    expect(offset(1000, "left")).toBe(-MAX);
    expect(offset(1000, "right")).toBe(MAX);
  });
  test("travel counts in the swipe's own direction; going back past the start is no travel", () => {
    expect(travel(-(START + 30), "left")).toBe(30);
    expect(travel(START + 30, "right")).toBe(30);
    expect(travel(40, "left")).toBe(0);
  });
  test("the pebble grows and fades in with the finger, whole at ARM", () => {
    expect(progress(0)).toBe(0);
    expect(progress(ARM / 2)).toBe(0.5);
    expect(progress(ARM * 2)).toBe(1);
  });
  test("armed at ARM, let go only 8px back: one tap per crossing, never a double buzz", () => {
    expect(armedAfter(false, ARM - 1)).toBe(false);
    expect(armedAfter(false, ARM)).toBe(true);
    expect(armedAfter(true, ARM - 7)).toBe(true);
    expect(armedAfter(true, ARM - 9)).toBe(false);
  });
  test("the pebble is on the side the row leaves", () => {
    const row = { left: 100, right: 300 };
    expect(markLeft("left", row, 16, false)).toBe(300 - 16 - 38);
    expect(markLeft("left", row, 16, true)).toBe(300 - 16 - 38);
    expect(markLeft("right", row, 16, false)).toBe(100 - 16 + 6);
    expect(markLeft("right", row, 16, true)).toBe(100 - 16 - 40);
    // A card as wide as the column: the pebble never goes off the screen's left edge.
    expect(markLeft("right", { left: 22, right: 374 }, 16, true)).toBe(22 - 16 + 6);
  });
});

describe("guards", () => {
  test("never from either edge of the screen (the system's back gestures)", () => {
    expect(startsAt(EDGE - 1, 390)).toBe(false);
    expect(startsAt(390 - EDGE + 1, 390)).toBe(false);
    expect(startsAt(EDGE, 390)).toBe(true);
    expect(startsAt(200, 390)).toBe(true);
  });
  test("never inside what scrolls sideways itself: code, a wide table, a strip", () => {
    const root = { scrollWidth: 390, clientWidth: 390, parentElement: null };
    const bubble = { scrollWidth: 300, clientWidth: 300, parentElement: root };
    const pre = { scrollWidth: 900, clientWidth: 280, parentElement: bubble };
    const word = { scrollWidth: 0, clientWidth: 0, parentElement: pre };
    const style = new Map<object, string>([[pre, "auto"]]);
    const ox = (n: object) => style.get(n) ?? "visible";
    expect(inSidewaysScroll(word, root, ox)).toBe(true);
    // A box as wide as its content, or one that clips without scrolling, is no reason not to swipe.
    expect(inSidewaysScroll({ ...word, parentElement: bubble }, root, ox)).toBe(false);
    style.set(pre, "hidden");
    expect(inSidewaysScroll(word, root, ox)).toBe(false);
    // The feed's own width never counts.
    expect(inSidewaysScroll(root, root, () => "auto")).toBe(false);
  });
  test("the listener applies each guard, keeps pan-y, and a long press still opens the menu at an edge", () => {
    expect(gestures).toContain("startsAt(ev.clientX, window.innerWidth)");
    expect(gestures).toContain("inSidewaysScroll(ev.target as HTMLElement, root,");
    expect(gestures).toContain("begin(dx, dy, !!s.link || !s.swipes)");
    expect(gestures).not.toContain("dx < -GIVE_UP");
    expect(css).toMatch(/\.scroll > \* \{\n {2}touch-action: pan-y;/);
    // The hold timer is set whatever the swipe guards say.
    expect(gestures.indexOf("s.hold = setTimeout")).toBeGreaterThan(gestures.indexOf("const swipes ="));
  });
  test("a haptic once on arming; the spring back is instant under reduced motion", () => {
    expect(gestures.match(/haptic\("light"\)/g)?.length).toBe(2); // arming, and the long press
    expect(gestures).toContain('if (armed) haptic("light")');
    expect(gestures).toContain('el.style.transition = still() ? "none" : "transform var(--t-back) var(--spring)"');
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\n {2}\.swipe-mark\.armed \{\n {4}animation: none;/);
  });
});

describe("every task card under a message is a reply target of its own", () => {
  const subjects = src("subjects.tsx");
  test("each card registers its own key and the pebble, and moves alone", () => {
    expect(subjects).toContain("const rk = replyKey(replyOfCard(msgSeq === undefined || A.cardsStay.has(msgSeq) ? c.msgSeq : msgSeq, c));");
    expect(subjects).toContain("data-reply={rk}");
    expect(subjects).toContain("<HoverReply k={rk} copy={false} />");
    expect(MOVES_ALONE).toContain(".subject-card");
    expect(gestures).toContain("el.closest(MOVES_ALONE)");
    expect(src("views.tsx")).toContain("<SubjectCards cards={cards} msgSeq={p.e.firstSeq} />");
  });
  test("a tap still opens the task; a swipe's or a long press's trailing click is swallowed", () => {
    expect(subjects).toContain("onClick={() => (held ? mendBrowser(held) : c.taskId && A.openTaskPage(c.taskId))}");
    expect(gestures).toContain('closest("button:not(.ask-row):not(.subject-row):not(.tile), textarea, input, .tray, .imprint")');
    expect(gestures).toContain("if (s.on) heldAt = Date.now();");
    expect(gestures).toContain('root.addEventListener("click", swallow, true);');
  });
  test("the reply names the card: its message, its key; the imprint is the card's title, state and line", async () => {
    const app = src("app.ts");
    expect(app).toContain("...(r.subject ? { subject: r.subject } : r.ask !== undefined");
    expect(reply).toContain('aria-label={t("reply.jump", card ? card.title : whoOf(from))}');
    expect(reply).toContain('const now = card && cardSays(A.S.cardNow(card) ?? card);');
    expect(reply).toContain("card={cardOf(r)}");
    expect(reply).toContain("card={r.card}");
    expect(src("views.tsx")).toContain("card={p.reply.card} still");
    // A card is never quoted as words (#307), read aloud, or given a second Read pebble.
    expect(src("quotes.tsx")).toContain("if (!r || r.subject) continue;");
    expect(reply).toContain('const reads = r?.from === "partner" && !r.subject;');
    expect(reply).toContain("!r.findId && !r.subject && <HoverRead");
  });
  test("with a mouse the pebble rests in the gutter left of the pointed card", () => {
    expect(css).toMatch(/\.subjects \.subject-card > \.hover-reply \{\n {2}right: calc\(100% \+ 8px\);/);
    expect(css).toContain(".subjects .subject-card[data-reply]:hover > .hover-reply {");
    expect(css).toMatch(/\.subject-card \{\n {2}position: relative;/);
  });
  test("the living message's sentence is a reply target too", () => {
    const views = src("views.tsx");
    const news = views.slice(views.indexOf("function News("), views.indexOf("function LivingLine("));
    expect(news).toContain('const rk = replyKey({ seq, from: "partner", quote: text });');
    expect(news).toContain('<div class="partner" data-reply={rk} data-seq={seq}>');
    expect(news).toContain("<HoverReply k={rk} />");
    expect(MOVES_ALONE).toContain(".living > .partner");
  });
});
