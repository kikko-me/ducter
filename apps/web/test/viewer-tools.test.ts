// D842: the picture viewer's tools. The level reads Fit or the share of actual pixels; a tap
// toggles Fit and Actual size; + / =, -, 0, 1 and R work; arrows step at fit and pan while
// zoomed; the hand shows only when the picture is larger than the view; the navigator only while
// zoomed on a wide screen; a quarter turn fits again.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  actualScaleOf,
  levelNext,
  navigatorEye,
  nextRotation,
  rotatedSize,
  showNavigator,
  clickZoom,
  pullLetsGo,
  stageClick,
  stagePress,
  viewerCommand,
  viewerLevel,
  zoomLimit,
  poseCommand,
  poseLayout,
} from "../src/media-keys.ts";

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const css = readFileSync(new URL("../static/app.css", import.meta.url), "utf8");

/** Every declaration block whose selector list includes `selector`. */
function blocks(selector: string): string[] {
  const out: string[] = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const items = m[1]!.split(",").map((s) => s.replace(/\s+/g, " ").trim());
    if (items.includes(selector)) out.push(m[2]!);
  }
  return out;
}

describe("the level (D842)", () => {
  test("Fit at the fit, else the share of actual pixels, 100% at actual size", () => {
    expect(viewerLevel(1, 4)).toEqual({ fit: true, pct: null });
    expect(viewerLevel(4, 4)).toEqual({ fit: false, pct: 100 });
    expect(viewerLevel(2, 4)).toEqual({ fit: false, pct: 50 });
    expect(viewerLevel(4.8, 4)).toEqual({ fit: false, pct: 120 });
  });

  test("a tap goes from Fit to Actual size and from anywhere else back to Fit", () => {
    expect(levelNext(1, 4)).toBe(4);
    expect(levelNext(4, 4)).toBe(1);
    expect(levelNext(2, 4)).toBe(1);
  });

  test("actual size is one picture pixel to one device pixel", () => {
    expect(actualScaleOf(1179, 590, 1)).toBeCloseTo(2, 2);
    expect(actualScaleOf(1179, 590, 2)).toBeCloseTo(1, 2);
    expect(actualScaleOf(900, 600, 2)).toBeCloseTo(0.75, 6);
  });

  test("the zoom limit is max(5×, 2× the actual size)", () => {
    expect(zoomLimit(1)).toBe(5);
    expect(zoomLimit(2)).toBe(5);
    expect(zoomLimit(4)).toBe(8);
  });
});

describe("the keys (D842)", () => {
  const v = { index: 1, count: 3, zoomed: false };
  test("+ / = zoom in, - zooms out, 0 fits, 1 is actual, R turns; Esc and Space close", () => {
    for (const k of ["+", "="]) expect(viewerCommand(k, v)).toBe("zoomIn");
    expect(viewerCommand("-", v)).toBe("zoomOut");
    expect(viewerCommand("0", v)).toBe("fit");
    expect(viewerCommand("1", v)).toBe("actual");
    expect(viewerCommand("r", v)).toBe("rotate");
    expect(viewerCommand("R", v)).toBe("rotate");
    expect(viewerCommand("Escape", v)).toBe("close");
    expect(viewerCommand(" ", v)).toBe("close");
  });

  test("arrows step at fit and pan while zoomed", () => {
    expect(viewerCommand("ArrowLeft", v)).toEqual({ index: 0 });
    expect(viewerCommand("ArrowRight", v)).toEqual({ index: 2 });
    expect(viewerCommand("ArrowLeft", { ...v, index: 0 })).toBeUndefined();
    expect(viewerCommand("ArrowRight", { ...v, index: 2 })).toBeUndefined();
    expect(viewerCommand("ArrowLeft", { ...v, zoomed: true })).toBe("panLeft");
    expect(viewerCommand("ArrowRight", { ...v, zoomed: true })).toBe("panRight");
    expect(viewerCommand("ArrowUp", { ...v, zoomed: true })).toBe("panUp");
    expect(viewerCommand("ArrowDown", v)).toBeUndefined();
  });
});

describe("the hand and the navigator (D842)", () => {
  test("grab whenever larger than the view, grabbing while dragging, a zoom hint at fit", () => {
    expect(blocks(".viewer.zoomed .stage").join(";")).toMatch(/cursor:\s*grab/);
    expect(blocks(".viewer .stage.can-pan").join(";")).toMatch(/cursor:\s*grab/);
    expect(blocks(".viewer.zoomed .stage:active").join(";")).toMatch(/cursor:\s*grabbing/);
    expect(blocks(".viewer .stage.panning").join(";")).toMatch(/cursor:\s*grabbing/);
    expect(blocks(".viewer:not(.zoomed) .v-slide img").join(";")).toMatch(/cursor:\s*zoom-in/);
  });

  test("the navigator only while zoomed past the fit, at 700 and wider", () => {
    expect(showNavigator(1, 1180)).toBe(false);
    expect(showNavigator(1.001, 1180)).toBe(false);
    expect(showNavigator(1.2, 390)).toBe(false);
    expect(showNavigator(1.2, 699)).toBe(false);
    expect(showNavigator(1.2, 700)).toBe(true);
    expect(showNavigator(1.2, 1400)).toBe(true);
  });

  test("the overview's outline follows the pan and the view", () => {
    const at = navigatorEye({ w: 400, h: 800 }, { w: 800, h: 600 }, 2, { x: 0, y: 0 });
    expect(at.width).toBeCloseTo(1, 6); // 800 / (400 * 2)
    expect(at.left).toBeCloseTo(0, 6);
    expect(at.top).toBeCloseTo(0.3125, 6); // the view is 600 of the 1600 tall, centred
    const right = navigatorEye({ w: 400, h: 800 }, { w: 800, h: 600 }, 2, { x: -400, y: 0 });
    expect(right.left).toBeCloseTo(0, 6); // the whole width is seen, twice over
    const down = navigatorEye({ w: 400, h: 800 }, { w: 800, h: 600 }, 2, { x: 0, y: 400 });
    expect(down.top).toBeCloseTo(0.0625, 6);
  });
});

describe("a quarter turn (D842)", () => {
  test("after a turn the picture fits again, and 0° comes when the picture is left", () => {
    expect(nextRotation(0)).toBe(90);
    expect(nextRotation(270)).toBe(0);
    expect(rotatedSize(1179, 2556, 0)).toEqual({ w: 1179, h: 2556 });
    expect(rotatedSize(1179, 2556, 90)).toEqual({ w: 2556, h: 1179 });
    expect(rotatedSize(1179, 2556, 180)).toEqual({ w: 1179, h: 2556 });
    expect(rotatedSize(1179, 2556, 270)).toEqual({ w: 2556, h: 1179 });
    const media = src("media.tsx");
    expect(media).toContain("setRot(nextRotation(rot))");
    expect(media).toContain("setRot(0)");
  });

  test("the viewer uses the shared controls for its tools", () => {
    const media = src("media.tsx");
    expect(media).toContain("<IconBtn");
    expect(media).toContain("kind=\"text\"");
    expect(media).toContain("media.zoomOut.key");
    expect(media).toContain("media.actual.key");
  });
});

describe("the hand: which press pans, and which click closes", () => {
  test("a press pans a picture larger than the view, pulls the strip at the fit, and ignores other buttons", () => {
    expect(stagePress(2.5, 0)).toBe("pan");
    expect(stagePress(1, 0)).toBe("strip");
    expect(stagePress(0.6, 0)).toBe("strip");
    expect(stagePress(2.5, 2)).toBe("none");
  });
  test("a click beside the picture makes it smaller: back to the fit, then away; a drag is no click", () => {
    // The stage holds the pointer, so a click on the picture lands on the stage too: it must not close.
    expect(stageClick(false, 0, 1)).toBeUndefined();
    expect(stageClick(true, 0, 1)).toBe("close");
    expect(stageClick(true, 0, 2)).toBe("fit");
    expect(stageClick(true, 40, 1)).toBeUndefined();
    expect(stageClick(true, 40, 2)).toBeUndefined();
  });
  test("a click zooms to the picture's own pixels where those are larger, never past four times", () => {
    expect([clickZoom(0.8), clickZoom(1.2), clickZoom(2), clickZoom(9)]).toEqual([2.5, 2.5, 2, 4]);
  });
  test("a pull lets go by how far or how quick, never past an end or against its way", () => {
    const mid = { index: 1, count: 3 };
    expect(pullLetsGo(-100, 0, 390, mid)).toBe(1);
    expect(pullLetsGo(100, 0, 390, mid)).toBe(-1);
    expect(pullLetsGo(-40, 0, 390, mid)).toBe(0);
    expect(pullLetsGo(-40, -0.8, 390, mid)).toBe(1);
    expect(pullLetsGo(-100, 0.8, 390, mid)).toBe(0); // turned back
    expect(pullLetsGo(-200, -1, 390, { index: 2, count: 3 })).toBe(0);
    expect(pullLetsGo(200, 1, 390, { index: 0, count: 3 })).toBe(0);
  });
  test("the stage routes its presses through them, and the navigator keeps its own", () => {
    const media = src("media.tsx");
    expect(media).toContain("stagePress(zNow.current.s, e.button)");
    expect(media).toContain("stageClick(bare.current.on, bare.current.moved, z.s)");
    expect(media).toMatch(/navDown = \(e: PointerEvent\) => \{\s*e\.stopPropagation\(\)/);
  });
});

// D867: a pose seen large, in the same viewer.
describe("the pose viewer (D867)", () => {
  test("its keys: Esc and Space close, arrows step and stop at the ends, nothing zooms or turns", () => {
    expect(poseCommand("Escape", { index: 2, count: 6 })).toBe("close");
    expect(poseCommand(" ", { index: 2, count: 6 })).toBe("close");
    expect(poseCommand("ArrowRight", { index: 2, count: 6 })).toEqual({ index: 3 });
    expect(poseCommand("ArrowLeft", { index: 2, count: 6 })).toEqual({ index: 1 });
    expect(poseCommand("ArrowRight", { index: 5, count: 6 })).toBeUndefined();
    expect(poseCommand("ArrowLeft", { index: 0, count: 6 })).toBeUndefined();
    for (const k of ["+", "=", "-", "0", "1", "r", "ArrowUp", "ArrowDown"]) expect(poseCommand(k, { index: 2, count: 6 })).toBeUndefined();
  });

  test("two grounds side by side on a wide screen, one above the other on a phone held upright, each as large as fits", () => {
    const wide = poseLayout(1400 - 168, 900 - 128);
    expect(wide.dir).toBe("row");
    expect(wide.ground).toBeGreaterThanOrEqual(560);
    const mac = poseLayout(1000 - 168, 760 - 128);
    expect(mac.dir).toBe("row");
    expect(mac.ground * 2 + 16).toBeLessThanOrEqual(1000 - 168);
    const phone = poseLayout(390 - 32, 844 - 128);
    expect(phone.dir).toBe("column");
    expect(phone.ground).toBeGreaterThan(300);
    expect(phone.ground * 2 + 16).toBeLessThanOrEqual(844 - 128);
    expect(phone.figure).toBe(Math.round(phone.ground * 0.84));
  });

  test("the grounds are Pebble's two papers in every theme, never the theme's own", () => {
    const root = blocks(":root").join("");
    expect(root).toContain("--pose-light: #fff6ea");
    expect(root).toContain("--pose-dark: #17120e");
    for (const b of blocks(':root[data-theme="dark"]')) expect(b).not.toContain("--pose-");
    expect(blocks(".viewer.poses .pv-paper").join("")).toContain("var(--pv-ground)");
    expect(src("theme.ts")).not.toContain("--pose-");
  });

  test("it is the picture viewer's layer: its top bar and side steps, opened as A.viewer, and it never answers the card", () => {
    const pv = src("pose-viewer.tsx");
    expect(pv).toContain("class={`viewer poses");
    expect(pv).toContain("<ViewerTop ");
    expect(pv).toContain("<ViewerSteps ");
    expect(pv).toContain("A.viewer = {");
    expect(pv).not.toMatch(/A\.decide|A\.addDrawn|"decide"/);
    expect(src("views.tsx")).toContain("A.viewer.poses ? <PoseViewer /> : <Viewer />");
    expect(src("partner-draft.tsx")).toMatch(/onClick=\{\(\) => openPoses\(/);
  });
});
