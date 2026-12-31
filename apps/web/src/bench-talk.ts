// The task's own talk, handed to the workbench by transcript.tsx: app.ts reaches the workbench while it is still being
// made, so the workbench can't import what itself waits for app.ts. Imports nothing.
import type { Block } from "@ducter/protocol/src/transcript.ts";
import type { ComponentChildren } from "preact";
import type { Task } from "./store.ts";
/** acts: a finished task's result buttons (views.tsx), for the end of its changes. */
export const benchTalk: { blocks?: (task: Task) => Block[]; acts?: (task: Task) => ComponentChildren } = {};
