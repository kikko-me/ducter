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
minutes after it were slow too. Two changes were then measured apart, in turn, three rounds each, with the disk held to 300
reads a second. The server was loaded, so **reads are counted, not seconds**: the count doesn't move with the load.

| 258 MB Log, reads from the disk for one turn, file cache emptied | Three rounds |
|---|---|
| Neither | 3,136, 3,555, 1,385 |
| The Log's own cache up to 64 MB, from 2 MB | 366, 349, 345 |
| The Log read once in order before the start | 1,145, 1,096, 1,201 |
| Both | 369, 1,197, 440 |
| Both, in a container of 1 GB (the cache is then 16 MB) | 389, 361, 756 |

- **The cache is the gain.** Reading ahead adds nothing to it, so it was left out.
- **The start is no quicker**: about 3,400 to 3,760 reads until it is up in every arm (one 5,464). Its largest single read is a scan
  of the tasks' steps, 2.9 s.
- **Memory:** Ducter used 109 to 170 MB in every arm, with no cost to be seen from the cache.
- **The first screen** took 4.4 to 4.8 s mostly (6.5 to 11.5 s at worst). About 3.6 s of that was 40 reads in a row, the last
  twelve steps of each open task to find one. It now reads newest first and usually takes one row. Counted in turn on the settled home, with
  the first reply: 2,416 to 2,528 reads before, 732 to 828 after; the screen alone 2.8 to 3.1 s before, 0.3 to 0.4 s after.

An earlier single run of both together (first screen 47.8 to 7.8 s) can't be told from the load and is withdrawn. No real hard
disk was used.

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

Built (D1261): the time of every reply in the log and in `ducter usage`; the Log's larger cache for a slow disk; the docs for the direct way.

Proposed, by what a person would feel:

1. **Words as they are written.** Less than it sounds: writing the last answer takes about 1.2 s. The gain is a line said before
   the work, which is held today because a task may take it as its acknowledgement or a later line may replace it.
2. **Less waiting behind another turn**, 12 % of the seconds.
3. **One compression window per connection**, after a try through a real tunnel: 70 % fewer bytes.
4. **A task's steps only to a window that shows the task.**
5. **The home's own address offered by itself** to a device in the same network.

**Summary.** Pick a quicker model first; the tunnel is not what makes a reply slow. On a hard
disk a reply now reads about a ninth of what it did; the start itself is as slow as before.
