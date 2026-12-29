// D1227: long reads of the Log in small pieces, so that everything else runs in between.
import type { LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";

/** Awaited between two steps of a long piece of work: lets everything else run once this has gone on for a moment. */
export function pauses(ms = 8): () => Promise<void> {
  let from = performance.now();
  return async () => {
    if (performance.now() - from < ms) return;
    await new Promise<void>((r) => setImmediate(r));
    from = performance.now();
  };
}

/** The first event from that time on. */
export function seqAt(log: Pick<LogStore, "read" | "head">, iso: string): number {
  let [a, b] = [1, log.head() + 1];
  while (a < b) {
    const mid = (a + b) >> 1;
    if ((log.read({ fromSeq: mid, limit: 1 })[0]?.ts ?? "~") < iso) a = mid + 1;
    else b = mid;
  }
  return a;
}

/** Every event of these kinds from there to the Log's end, oldest first. */
export async function* inPieces(log: Pick<LogStore, "read" | "head">, q: { stream?: string; kinds: LogEvent["kind"][]; text?: string; from: number }, pause = pauses()): AsyncGenerator<LogEvent> {
  const step = 500;
  for (let at = q.from; at <= log.head(); at += step) {
    const { from: _, ...how } = q;
    yield* log.read({ ...how, fromSeq: at, beforeSeq: at + step, limit: step });
    await pause();
  }
}
