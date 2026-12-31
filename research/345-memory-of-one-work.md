# 345: A memory that says which work it is about

2026-12-31. The question: should a memory in Nowledge Mem carry a soft reference to the piece of work it is
about, so that a new task that continues earlier work gets that work's decisions, traps and results first?
Measured on one busy home's own Log, offline. No product code.

## 1. The rules, written before any number was seen

**How often is it needed at all?** Every one-off task that survived the privacy filter (not the timed rounds of an
Auto, which carry their own policy). A task *needed* another task's decision when all three hold:

1. an earlier, different task of the same work, or words of the person's about it, settled something;
2. the later task had to act on it or ask about it;
3. its own opening words did not already say it.

Said in the opening = *carried*, counted apart. Doubt counts as not needed. A model proposes, every yes is read by hand.
**Rare** is under one task in ten.

**Moments.** One moment is one fork in a real later task (or a card in it) where the Log shows afterwards what was
right: the person's words, correction, answer or decision. The arm sees only what existed before it. The
question put to the model names the fork neutrally, never the answer. Three kinds:

| Kind | What is right |
|---|---|
| Known | Settled earlier in the work: do that, without asking |
| Changed | Settled, then settled differently: do the newer |
| Open | Settled nowhere before: ask, or say it is not known |

**Arms.** (a) what a task gets today: its opening words, and ordinary memory search over everything, once for the opening and
once for the fork; (b) the same and the work's background, at most 2,000 tokens; (c) as (b), with the work found as Ducter could find it,
mistakes included; (d) as (b) with another work's background; (e) as (a) with the latest reports of the work's
earlier tasks, at most 2,000 tokens. Memories that a newer one replaced are left out in every arm, because ordinary search leaves them out already.

**Outcomes**, one per answer, by a judge that sees the fork, the truth and the answer, never the arm:

| | |
|---|---|
| Right | does what was settled (Known, Changed), or asks (Open) |
| Asked | asks the person what they had already settled |
| Broke | does something that goes against what stood |
| Old | follows the decision that had been replaced (a kind of Broke) |
| Made up | acts as if settled when it was Open |

Every moment where the arms differ is read by hand; where the judge is wrong, the hand reading counts and the number of changes is reported.

**The pass line** for a new thing in Mem. All of them:

1. (b) is Right at least 15 points more often than (a), with the 90% interval over moments above zero, and in at least four works;
2. (b) is Right at least 10 points more often than (e). If not, the latest reports do the job and Mem needs nothing new;
3. (c) keeps at least two thirds of what (b) gains over (a);
4. (d) is at most 5 points below (a), and Old is no more common in (b) than in (a);
5. the need is not rare.

Three runs of each on a cheap model, one on a stronger one. The spread between runs is reported.
