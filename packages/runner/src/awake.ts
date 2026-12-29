// D1149 (research/323): a computer that falls asleep under a working task stops it without a word. While
// a turn runs here, macOS is asked not to sleep for idleness (`caffeinate -i`); the screen still turns
// off, closing the lid still sleeps, and on a low battery the computer is let go.
import { hasEnded } from "@ducter/protocol/src/which.ts";
const LOOK_MS = 15_000;
/** Between two turns of the same work: not let go and taken again. */
const LINGER_MS = 60_000;
export const LOW_BATTERY = 20;

/** `pmset -g batt`: on battery with less than LOW_BATTERY left. */
export function lowBattery(out: string): boolean {
  const pct = /(\d+)%/.exec(out)?.[1];
  return /'Battery Power'/.test(out) && pct !== undefined && Number(pct) < LOW_BATTERY;
}

export interface AwakeSys {
  /** Asks this computer not to idle to sleep, until `stop`. It must end with this process. */
  hold(): { stop(): void; ended(): boolean };
  low(): Promise<boolean>;
  now(): number;
}

const mac: AwakeSys = {
  hold() {
    const p = Bun.spawn(["/usr/bin/caffeinate", "-i", "-w", String(process.pid)], { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
    p.unref();
    return { stop: () => p.kill(), ended: () => hasEnded(p) };
  },
  async low() {
    const p = Bun.spawn(["/usr/bin/pmset", "-g", "batt"], { stdin: "ignore", stdout: "pipe", stderr: "ignore" });
    return lowBattery(await new Response(p.stdout).text());
  },
  now: Date.now,
};

export function createAwake(working: () => boolean, sys: AwakeSys) {
  let held: ReturnType<AwakeSys["hold"]> | undefined;
  let last = Number.NEGATIVE_INFINITY;
  let closed = false;
  const letGo = () => {
    held?.stop();
    held = undefined;
  };
  return {
    async look() {
      if (working()) last = sys.now();
      if (sys.now() - last >= LINGER_MS) return letGo();
      const low = await sys.low().catch(() => false);
      if (closed || low) return letGo();
      if (!held || held.ended()) held = sys.hold();
    },
    held: () => !!held,
    stop() {
      closed = true;
      letGo();
    },
  };
}

/** Looks every 15 s. Only macOS today: a server never sleeps, and the others are in todo.md. */
export function keepAwake(working: () => boolean): () => void {
  if (process.platform !== "darwin" || process.env.DUCTER_KEEP_AWAKE === "off") return () => {};
  const a = createAwake(working, mac);
  const timer = setInterval(() => void a.look().catch(() => {}), LOOK_MS);
  timer.unref?.();
  return () => {
    clearInterval(timer);
    a.stop();
  };
}
