// A demo core for the picture viewer (D1243): a conversation with three pictures drawn here (a tall chart, a
// wide one, a tall one), so a check needs no files. test/viewer-hand.test.ts drives it.
//   DUCTER_PORT=7798 DUCTER_DATA_DIR=<scratch> DEMO_LANG=zh bun apps/web/demo-viewer.ts
import { deflateSync } from "node:zlib";
import type { MediaRef } from "@ducter/protocol";
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const core = startCore({ ooSource: noOo, persona: { id: "default", name: "Ducter", identity: "" }, hostname: "127.0.0.1" });
core.setRunner(stubRunner(core));
core.setPartner({ onTrigger() {} });
const store = (core as unknown as { media: { put(b: Uint8Array, o?: object): MediaRef } }).media;

/** A bar chart as a PNG: white paper, two colours of bars, drawn row by row. */
function chart(w: number, h: number, ink: [number, number, number]): Uint8Array {
  const raw = Buffer.alloc((w * 3 + 1) * h, 255);
  const row = Math.round(h / 16);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    const n = Math.floor(y / row);
    const long = (((n * 37) % 60) + 25) / 100;
    const [r, g, b] = n % 2 ? [150, 150, 150] : ink;
    if (y % row > row * 0.7 || n < 1 || n > 14) continue;
    for (let x = Math.round(w * 0.1); x < w * (0.1 + 0.85 * long); x++) raw.set([r!, g!, b!], y * (w * 3 + 1) + 1 + x * 3);
  }
  const piece = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(Bun.hash.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), piece("IHDR", head), piece("IDAT", deflateSync(raw)), piece("IEND", Buffer.alloc(0))]);
}

const said = core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: zh ? "三张图发我看看" : "Show me the three charts" } });
const media = [store.put(chart(900, 1100, [43, 125, 225])), store.put(chart(1600, 900, [232, 118, 59])), store.put(chart(800, 1600, [80, 170, 110]))];
core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: zh ? "都在这里。" : "Here they are.", replyTo: said.seq, media } });
console.log(`[demo] up at http://127.0.0.1:${core.port}/app (data: ${core.dataDir})`);
