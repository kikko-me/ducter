// Ducter's own container image (design/box.md, docker/). The image carries one file that says so:
// known, never guessed from a container's traces.
import { existsSync, readFileSync } from "node:fs";

export const IMAGE_MARK = "/etc/ducter-image";
/** The person's one folder in the image: mounted once, everything that is theirs. */
export const IMAGE_DATA = "/data";
/** How a container gets a newer Ducter, run where its compose.yaml is (docs/install.md). */
export const IMAGE_UPDATE = "docker compose pull && docker compose up -d --force-recreate";

/**
 * What an image has to provide for this Ducter to run in it, as one number (D1300). Raise it, and the same number in
 * docker/Dockerfile, when the program needs something an older image hasn't: a library, another fence.py, another
 * keep.py. The release states it (SHA256SUMS.txt's `# ducter-image N`), and a container whose image says less gets
 * the new image's line instead of a download.
 */
export const IMAGE_LEVEL = 1;

/** The image's own version, and what it provides (none said: an image from before it updated itself). */
export function readImageMark(file = IMAGE_MARK): { version: string; gives: number } | undefined {
  try {
    const [version = "", gives = ""] = readFileSync(file, "utf8").split("\n");
    return { version: version.trim(), gives: /^\d{1,6}$/.test(gives) ? Number(gives) : 0 };
  } catch {
    return undefined;
  }
}

let known: boolean | undefined;
export const inImage = (): boolean => (known ??= process.platform === "linux" && existsSync(IMAGE_MARK));
