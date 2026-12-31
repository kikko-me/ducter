// D653 (research/244 rules 1 and 8): one living card per subject, hanging from the message
// that started the work. It says the subject's title in words, its state in one line and the newest
// real progress, and is revised in place — the report never becomes another message. The Mac draws
// the same (apps/desktop/internal/views/subjectcard.go); a row opens the task that keeps the card.
// #329: each card is a reply target of its own: a swipe (it moves alone), a long press, the pebble
// beside it with a mouse, a right click; the reply goes to that card's task.
import type { SubjectCard } from "@ducter/protocol";
import { A } from "./app.ts";
import { AskMark } from "./asks.tsx";
import { duration } from "./format.ts";
import { HoverReply, replyKey, replyOfCard } from "./reply.tsx";
import { RowMark } from "./row.tsx";
import { attention } from "./store.ts";
import { signOf } from "./row-says.ts";
import { mendBrowser } from "./set-land.ts";
import { browserHeldOn, deviceWait, replacesReason } from "./where.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** The state as the mark the rest of the app uses, and its one word. */
function stateOf(c: SubjectCard): { mark: "working" | "done" | "needs_you" | "failed" | "stopped" | "waiting" | "rounds"; word: string } {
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

export function SubjectCards({ cards, msgSeq }: { cards: SubjectCard[]; msgSeq?: number }) {
  if (!cards.length) return null;
  return (
    <section class="subjects" data-cards={msgSeq} aria-label={t("subject.label")}>
      {cards.map((c) => {
        const s = stateOf(c);
        const held = s.mark === "needs_you" ? browserHeldOn(c.line) : undefined;
        const rk = replyKey(replyOfCard(msgSeq === undefined || A.cardsStay.has(msgSeq) ? c.msgSeq : msgSeq, c));
        return (
          <div class={`subject-card s-${s.mark}`} key={c.key} data-subject={c.key} data-reply={rk}>
            <button
              type="button"
              class="subject-row"
              disabled={!c.taskId}
              aria-label={`${c.title}: ${s.word}`}
              onClick={() => (held ? mendBrowser(held) : c.taskId && A.openTaskPage(c.taskId))}
            >
              {s.mark === "stopped" || s.mark === "waiting" || s.mark === "rounds" ? <RowMark k={s.mark} /> : <AskMark state={s.mark} />}
              <span class="subject-text">
                <span class="subject-head">
                  <span class="subject-title" dir="auto">
                    {c.title}
                  </span>
                  <span class="subject-state">{s.word}</span>
                </span>
                {c.line && (
                  <span class="subject-line" dir="auto">
                    {deviceWait(c.line) ?? replacesReason(c.line) ?? c.line}
                  </span>
                )}
                {c.info && (
                  <span class="subject-info" dir="auto">
                    {c.info}
                  </span>
                )}
                {!!c.took && <span class="subject-took">{t("task.footer.took", duration(A.L, c.took))}</span>}
                {c.progress && c.progress !== c.line && (
                  <span class="subject-progress" dir="auto">
                    {c.progress}
                  </span>
                )}
              </span>
            </button>
            <HoverReply k={rk} copy={false} />
          </div>
        );
      })}
    </section>
  );
}
