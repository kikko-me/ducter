// The task's own talk, handed to the workbench by transcript.tsx: app.ts reaches the workbench while it is still being
// made, so the workbench can't import what itself waits for app.ts. Imports nothing.
import type { Block } from "@ducter/protocol/src/transcript.ts";
import type { Task } from "./store.ts";
export const benchTalk: { blocks?: (task: Task) => Block[] } = {};
