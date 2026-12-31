// D1261: how much memory there is, for what follows its size (log.ts's cache).
import { readFileSync } from "node:fs";
import { totalmem } from "node:os";
import { memoryLimit } from "../../protocol/src/resources.ts";

const text = (path: string): string | undefined => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
};
/** All the memory this process may use, a container's own limit counted. */
export const memoryHere = (): number => (process.platform === "linux" ? memoryLimit(text, totalmem()) : totalmem());
