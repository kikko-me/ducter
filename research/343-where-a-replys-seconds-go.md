# 343: where a reply's seconds go

**2026-12-31.** For D1261. A NAS user's report: Ducter in a container on a NAS with hard disks, reached from the Mac app
through a Cloudflare tunnel, took 14 to 17 s to answer a few characters. They asked what takes the time, whether a direct
way in their own network can be had, and for a log that splits it.

**Answer: nearly all of it is the AI, then waiting behind another turn, then the disk just after a start. The way
between the parts is a fraction of a second.** What our own talk wastes is bytes, not seconds.

VERIFIED means measured or run here; DOCUMENTED, read in a vendor's docs; INFERRED, our reading. Not measured at all: the
reporter's own NAS, their provider, and a real Cloudflare tunnel (delay and loss were put on a direct link instead).

## 1. A real home, 96 hours

VERIFIED, from a busy home's Log (times only), 205 messages of the person's.

| Part | p50 | Share of all the seconds |
|---|---|---|
| Seeing whether it is for a task (when it is asked) | 2.7 s | 6 % |
| Waiting behind another turn (26 messages) | 11.3 s | 12 % |
| The turn itself, the agent and its model | 15.6 s | 81 % |
| **Sent to first words** | **19.7 s** (p90 47 s) | |

- A turn of up to 150 output tokens: p50 5.7 s. A turn that starts a fresh session: 49.5 s against 12.6 s (D1262).
- The partner's words are written when the turn ends, so the first words wait for the last.

## 2. The same path with a model that answers at once

VERIFIED, a container on a shared, busy server; the client in another container. What is left is Ducter's own time.

| | A short reply |
|---|---|
| Small home, near | 0.12 s |
| Small home, 200 ms and 1 % loss | 0.29 s |
| Small home, 400 ms and 2 % loss | 0.53 s |
| Log of 258 MB, near | about 1 s (the server was loaded) |
| 258 MB, disk held to 30 reads a second, everything settled | 0.39 s, 2 reads |

The agents' own time around a model that answers at once (this Mac): pi 311 ms for the first turn, then 3 to 4 ms; Claude
Code 100 ms, then 5 to 7 ms. DeepSeek Harness was not measured. So a short reply of 14 to 17 s on pi is nearly all its
model and provider (INFERRED).

## 3. A slow disk

VERIFIED: with the disk held to 30 reads a second, a start took 61 to 94 s with the whole home standing still, and the
minutes after it were slow too. Two changes, measured together, **one run each on a loaded server**:

| 258 MB Log, 30 reads a second | Before | Both changes |
|---|---|---|
| Up after a cold start | 80 s | 78 s |
| First screen right after it | 47.8 s | 7.8 s |
| First three replies | the connection dropped | 7.1 s p50 |
| A reply with the file cache emptied before every turn | 19.2 s p50 | 8.5 s p50 |

1. **The Log is read once in order before a start opens it**, only when a dozen small reads average over 2 ms: up to 1 GB,
   never over half of what is free. The hold counts reads, not bytes, so the read in one go took 67 s here. A real hard disk
   reads in order at 100 MB/s or more, so the start itself should gain there (INFERRED, not measured).
2. **The Log's own cache is up to 64 MB, from 2 MB.** One turn read more pages than the old one held.

What each gives alone was not separated, and the memory after it was not read.

## 4. The wire

VERIFIED on the same 96 hours, replayed for one window: 221 MB of events in the Log, of which a task's steps are 71 %, the living message
9.5 %, the partner's words 0.8 %. To a window: 60.9 MB as text, 58.9 MB as sent today (only frames over 16 KB are
compressed), **17.6 MB with one compression window per connection**. An hour's median is 2.45 MB. A short turn is 6 or 7
frames, 2.1 KB; a cold open 478 KB. Every window gets every event, so two windows cost twice.

This costs a phone data and battery, not a reply its seconds. Whether WebSocket compression passes a Cloudflare tunnel is
**not known**: Cloudflare's WebSocket docs say nothing on it, and it was not tried.

## 5. A direct way

VERIFIED by code: `ducter reach add http://<address>:7777` files a private address as *Same network*, ranked before the
tunnel. The Mac app looks every 30 s and moves after two good answers; the phone apps choose when they come to the front.
Each checks the home's signature first. In the lab the command took and the address proved itself, while the home's own
check said "No answer from here" (the disk was held then; not tried again). Nothing finds the address by itself, and
inside Docker Ducter sees only Docker's own. The docs didn't say any of this.

It saves the trip only: a few tenths of a second a reply.

## Implications for Ducter

Built (D1261): the time of every reply in the log and in `ducter usage`; the slow-disk start; the docs for the direct way.

Proposed, by what a person would feel:

1. **Words as they are written.** The one change that shortens every wait. The checks on a reply run on the whole reply
   today; showing words before them is the author's to decide.
2. **Less waiting behind another turn**, 12 % of the seconds.
3. **One compression window per connection**, after a try through a real tunnel: 70 % fewer bytes.
4. **A task's steps only to a window that shows the task.**
5. **The home's own address offered by itself** to a device in the same network.

**Summary.** Pick a quicker model first; the tunnel is not what makes a reply slow. A hard disk makes the minutes after a
start slow, and that part is now better.
