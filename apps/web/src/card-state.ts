// How a card of work is now, as its mark and one word: read by the card (subjects.tsx) and by the small
// copy of it a reply carries (reply.tsx), so the two never say different things (D1266). The Mac's:
// cardState in subjectcard.go.
import type { SubjectCard } from "@ducter/protocol";
import { A } from "./app.ts";
import { signOf } from "./row-says.ts";
import { attention } from "./store.ts";

const t = (key: string) => A.L.t(key);

/** The state as the mark the rest of the app uses, and its one word. */
export function cardSays(c: Pick<SubjectCard, "state" | "taskId">): { mark: "working" | "done" | "needs_you" | "failed" | "stopped" | "waiting" | "rounds"; word: string } {
  switch (c.state) {
    case "waiting": {
      // D1266: the card keeps "it stopped to wait" from the report; whether that is the person's is the
      // task's one state (D661), the same word its row in Tasks says.
      const x = c.taskId ? A.S.tasks.get(c.taskId) : undefined;
      const sign = x && attention(x) === "blocked" ? signOf(x) : "needs";
      if (sign === "stopped") return { mark: "stopped", word: t("onhand.state.stopped") };
      if (sign === "waiting" || sign === "rounds") return { mark: sign, word: t("onhand.state.waiting") };
      return { mark: "needs_you", word: t("subject.waiting") };
    }
    case "left":
      return { mark: "stopped", word: t("subject.left") }; // D1164
    case "done":
      return { mark: "done", word: t("subject.done") };
    case "failed":
      return { mark: "failed", word: t("subject.failed") };
    default:
      return { mark: "working", word: t("subject.working") };
  }
}
