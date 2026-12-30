// D206: the parts of the picture code that need no page (media.tsx uses them; tests read them).

/** A picture this device makes ready (scaled, re-encoded); anything else goes as the file it is (D259). */
export function isPictureFile(f: { type: string; name: string }): boolean {
  if (/^image\/(jpeg|png|gif|webp|heic|heif|avif)$/.test(f.type)) return true;
  return !f.type && /\.(heic|heif|jpe?g|png|gif|webp|avif)$/i.test(f.name);
}

/** Files a person dropped, pasted or picked: the pictures among them (HEIC included), and every other file (D259). */
export function picturesIn(files: Iterable<File>): { pics: File[]; other: number; files: File[] } {
  const pics: File[] = [];
  const rest: File[] = [];
  for (const f of files) (isPictureFile(f) ? pics : rest).push(f);
  return { pics, other: rest.length, files: rest };
}

/** The keys of the viewer: Esc closes, ←/→ move and stop at the ends. */
export function viewerKey(key: string, v: { index: number; count: number }): { index: number } | "close" | undefined {
  if (key === "Escape") return "close";
  if (key === "ArrowRight" && v.index < v.count - 1) return { index: v.index + 1 };
  if (key === "ArrowLeft" && v.index > 0) return { index: v.index - 1 };
  return undefined;
}

// ---------- D842: the viewer's tools ----------

/** What a key asks the viewer to do (D842). Arrows step at fit and pan while zoomed; Esc/Space
 *  close as they did (D206). */
export type ViewerCommand =
  | "close"
  | "zoomIn"
  | "zoomOut"
  | "fit"
  | "actual"
  | "rotate"
  | "panLeft"
  | "panRight"
  | "panUp"
  | "panDown"
  | { index: number };

export function viewerCommand(key: string, v: { index: number; count: number; zoomed: boolean }): ViewerCommand | undefined {
  if (key === "Escape" || key === " ") return "close";
  if (key === "+" || key === "=") return "zoomIn";
  if (key === "-") return "zoomOut";
  if (key === "0") return "fit";
  if (key === "1") return "actual";
  if (key === "r" || key === "R") return "rotate";
  if (key === "ArrowRight") return v.zoomed ? "panRight" : v.index < v.count - 1 ? { index: v.index + 1 } : undefined;
  if (key === "ArrowLeft") return v.zoomed ? "panLeft" : v.index > 0 ? { index: v.index - 1 } : undefined;
  if (key === "ArrowDown") return v.zoomed ? "panDown" : undefined;
  if (key === "ArrowUp") return v.zoomed ? "panUp" : undefined;
  return undefined;
}

/** Actual size is 1 picture pixel to 1 device pixel (D842): the CSS width a picture of `w` pixels
 *  takes at this device's pixel ratio. */
export function actualWidth(w: number, dpr = 1): number {
  return Math.max(1, w) / Math.max(1, dpr);
}

/** The scale (against the fitted picture, 1) that shows a picture at its own pixels. */
export function actualScaleOf(w: number, fittedWidth: number, dpr = 1): number {
  return actualWidth(w, dpr) / Math.max(1, fittedWidth);
}

/** The zoom limit: five times the fit, or twice the actual size, whichever is further (D842). */
export function zoomLimit(actual: number): number {
  return Math.max(5, actual * 2);
}

export type ViewerLevel = { fit: true; pct: null } | { fit: false; pct: number };

/** The level shown: Fit at the fit, else the share of actual pixels (100% at actual size). */
export function viewerLevel(scale: number, actual: number): ViewerLevel {
  if (Math.abs(scale - 1) < 0.001) return { fit: true, pct: null };
  return { fit: false, pct: Math.round((scale / Math.max(0.0001, actual)) * 100) };
}

/** What the level's tap does next: actual size from the fit, the fit from anywhere else. */
export function levelNext(scale: number, actual: number): number {
  return Math.abs(scale - 1) < 0.001 ? actual : 1;
}

/** The navigator shows only while the picture is larger than the view, on a wide screen (D842;
 *  the Mac always has the room). */
export function showNavigator(scale: number, viewportWidth: number): boolean {
  return scale > 1.001 && viewportWidth >= 700;
}

/** A picture's own size after a quarter turn. */
export function rotatedSize(w: number, h: number, degrees: number): { w: number; h: number } {
  const r = ((degrees % 360) + 360) % 360;
  return r === 90 || r === 270 ? { w: h, h: w } : { w, h };
}

/** The next quarter turn. */
export function nextRotation(degrees: number): number {
  return (((degrees + 90) % 360) + 360) % 360;
}

/** Where the visible part sits in the overview: the whole picture at `box`, the view at `view`,
 *  and the pan in screen pixels. Returns CSS-ready fractions of the overview. */
export function navigatorEye(
  picture: { w: number; h: number },
  view: { w: number; h: number },
  scale: number,
  pan: { x: number; y: number },
): { left: number; top: number; width: number; height: number } {
  const bw = Math.max(1, picture.w * scale);
  const bh = Math.max(1, picture.h * scale);
  const vw = Math.min(1, view.w / bw);
  const vh = Math.min(1, view.h / bh);
  const cx = 0.5 - pan.x / bw;
  const cy = 0.5 - pan.y / bh;
  return {
    left: Math.max(0, Math.min(1 - vw, cx - vw / 2)),
    top: Math.max(0, Math.min(1 - vh, cy - vh / 2)),
    width: vw,
    height: vh,
  };
}

/**
 * What a press on the viewer's stage is for: the hand pans a picture larger than the view, at the
 * fit the strip is pulled (sideways to the next picture, down to close). The navigator keeps its
 * own presses and never reaches the stage.
 */
export function stagePress(scale: number, button: number): "pan" | "strip" | "none" {
  if (button !== 0) return "none";
  return scale > 1.001 ? "pan" : "strip";
}

/**
 * What a click on the stage beside the picture does (D1243): it makes the picture smaller. Zoomed,
 * back to the fit; at the fit, back into its tile. Only a press that went down on the bare stage
 * and barely moved: the stage holds the pointer while pressed, so the click lands on it whatever
 * was pressed, and where the press went down is what counts.
 */
export function stageClick(downOnBare: boolean, moved: number, scale: number): "fit" | "close" | undefined {
  if (!downOnBare || moved >= 4) return undefined;
  return scale > 1.01 ? "fit" : "close";
}

/** How far a click on the picture zooms in: its own pixels where that is clearly larger, up to
 *  four times the fit, else two and a half times (D1243). */
export function clickZoom(actual: number): number {
  return actual >= 1.5 ? Math.min(actual, 4) : 2.5;
}

/**
 * Where a sideways pull lets go (D1243): 1 the next picture, -1 the previous, 0 back. Past a fifth
 * of the view (at most 140), or quick in the same direction. `x` is how far the strip is pulled (left is
 * negative), `v` the finger's speed in px/ms.
 */
export function pullLetsGo(x: number, v: number, w: number, at: { index: number; count: number }): -1 | 0 | 1 {
  const far = Math.min(w * 0.2, 140);
  if ((x <= -far && v < 0.3) || (x < -16 && v < -0.35)) return at.index < at.count - 1 ? 1 : 0;
  if ((x >= far && v > -0.3) || (x > 16 && v > 0.35)) return at.index > 0 ? -1 : 0;
  return 0;
}

// ---------- D867: a pose seen large, on a light and a dark ground ----------

/** The pose viewer's keys: the picture viewer's (Esc and Space close, ←/→ step and stop at the
 *  ends), with nothing to zoom, pan or turn. */
export function poseCommand(key: string, v: { index: number; count: number }): "close" | { index: number } | undefined {
  const r = viewerCommand(key, { ...v, zoomed: false });
  return r === "close" || typeof r === "object" ? r : undefined;
}

/** The space between the two grounds. */
export const POSE_GAP = 16;

/**
 * The two grounds in a stage of w × h: side by side, or one above the other where that makes each
 * larger (a phone held upright). Each ground is a square as large as fits (at most 600), and the
 * figure stands in it at 84% of its side.
 */
export function poseLayout(w: number, h: number, gap = POSE_GAP): { dir: "row" | "column"; ground: number; figure: number } {
  const row = Math.min((w - gap) / 2, h);
  const col = Math.min(w, (h - gap) / 2);
  const dir = col > row ? "column" : "row";
  const ground = Math.max(72, Math.floor(Math.min(dir === "row" ? row : col, 600)));
  return { dir, ground, figure: Math.round(ground * 0.84) };
}
