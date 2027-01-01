// D929 on the web: an opened task's composer row stands on one line and gives way in one order.
// The row is measured as it would be with everything shown, and gives up, in turn, the hints
// (「/ 能做的」 「⌘L 输入」; they only teach), the meter's word (its ring and figure stay), the
// agent's name, then the effort's word (its level mark stays); only then does the model's name cut.
// The Mac's cmpFit (composertune.go).

/** What the row gives up, in the order it gives it up. */
export const DROPS = ["hints", "ring", "agent", "effort"] as const;
export type Drop = (typeof DROPS)[number];

/** The room kept free so nothing touches its neighbour (S4, as the Mac's). */
export const FIT_MARGIN = 16;

/**
 * How many of DROPS the row gives up to fit `room`: `fixed` is what never gives way (attach, the
 * chip's model, mark and caret, the ring and its figure, Stop and Send, and the gaps between them);
 * `parts` what each drop saves, in DROPS order (0 when it isn't there).
 */
export function fitLevel(room: number, fixed: number, parts: readonly number[]): number {
  let w = fixed + parts.reduce((a, b) => a + b, 0);
  for (let level = 0; level < DROPS.length; level++) {
    if (w + FIT_MARGIN <= room) return level;
    w -= parts[level] ?? 0;
  }
  return DROPS.length;
}

/** The words for `data-drop` at a level: "hints ring agent" gives up the first three. */
export const dropsAt = (level: number) => DROPS.slice(0, level).join(" ");

const shown = (e: Element | null | undefined): e is HTMLElement => !!e && getComputedStyle(e).display !== "none" && e.getClientRects().length > 0;

/** Whether this document can be measured: a real browser lays out; a test's bare DOM does not. */
export const canMeasure = (box: Element) =>
  typeof ResizeObserver === "function" && typeof MutationObserver === "function" && typeof getComputedStyle === "function" && typeof box.getClientRects === "function" && typeof box.getBoundingClientRect === "function";
/** Drawn smaller for a moment (a panel on its way out of its house), a row is still measured at its own size. */
let scale = 1;
const width = (e: Element | null | undefined) => (shown(e) ? e.getBoundingClientRect().width / scale : 0);
const gapOf = (e: Element | null | undefined) => (shown(e) ? parseFloat(getComputedStyle(e).columnGap) || 0 : 0);

/**
 * Measures a tiered composer card with everything shown (the `measuring` class lifts the chip's
 * caps) and returns what its row gives up. Reads layout twice; call it on a size change or when
 * what the row holds changes, never per keystroke.
 */
export function measureFit(box: HTMLElement): number {
  box.dataset.drop = "";
  box.classList.add("measuring");
  scale = box.getBoundingClientRect().width / box.offsetWidth || 1;
  try {
    const cs = getComputedStyle(box);
    const room = box.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    const gap = parseFloat(cs.columnGap) || 0;
    const s3 = parseFloat(cs.getPropertyValue("--s3")) || 12;
    const row = [...box.children].filter((c) => shown(c) && !c.matches(".words, .composer-top, .mention-pop") && getComputedStyle(c).position !== "absolute");
    let all = row.reduce((a, c) => a + width(c), 0) + gap * Math.max(0, row.length - 1);
    // Stop and Send are kept S3 more apart than the row's gap; so are the hints and what follows them.
    if (row.some((c) => c.matches(".stop"))) all += s3;
    const hints = box.querySelector(".cmp-hints");
    const hintsW = shown(hints) ? width(hints) + gap + s3 : 0;
    if (hintsW) all += s3;
    const chip = box.querySelector(".ctune-chip");
    const chipGap = gapOf(chip);
    const agent = chip?.querySelector(".a");
    const agentW = shown(agent) ? width(agent) + chipGap : 0;
    const e = chip?.querySelector(".e");
    const eWord = e?.querySelector(":scope > span");
    // The effort's word goes and its level mark stays; with no mark the whole .e goes.
    const effortW = !shown(eWord) ? 0 : e!.querySelector(".lvl") ? width(eWord) + gapOf(e) : width(e) + chipGap;
    const ring = box.querySelector(".ctx-btn");
    const word = ring?.querySelector(".w");
    // Only a ring with a figure gives up its word: a ring alone would say nothing.
    const ringW = shown(word) && ring!.querySelector(".pct") ? width(word) + gapOf(ring) : 0;
    return fitLevel(room, all - hintsW - agentW - effortW - ringW, [hintsW, ringW, agentW, effortW]);
  } finally {
    box.classList.remove("measuring");
  }
}
