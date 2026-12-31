# The land: the same things, each in a spot of its own (D1288)

**Status:** the home's side is built (who stands where, what each wears, the frame). Nothing draws it yet: the web and the Mac come next, behind today's Tasks, and no one's default changes until the author has used it on their own work.

**Who and what for.** Somebody with twenty things open who looks at Tasks and doesn't know what is going on. A list makes them read; a place they know makes them look: that lantern has stood there since Monday, and it is lit. That only works if nothing wanders, so the whole of this note is about staying put.

## What the home keeps

One land for all of a person's devices, in `land.json` in the data folder:

- **who stands where** (`land-rule.ts`): three columns of rows, a table of places and seats. It is never worked out again from what is on hand;
- **what each thing wears** (`land-looks.ts`): one picture, given when it arrives and kept;
- **which ground each place has**: a number given once, for its colour and landmark;
- **the day it was last tidied**, and what moved then.

What a thing is, how it stands, what it asks and which place it belongs to are not kept here. They are `OnHand.things` (D1259, D1286, D1287), and the land is brought up to date from them each time On hand goes to a window that shows it. So it reads nothing of the Log (D1279), and nothing is said twice.

## The rule

1. **During a day nothing that stands ever moves.** A new thing takes its place's first free seat, the row beneath if that is open, else a spot on the open meadow until the morning.
2. **Morning is the first time a person opens the page on a new day** (`things_look` from a window that shows the land), never midnight while they look. Places with two or more things on the meadow get their ground; what stood away walks home; at most two places without room get some. What moved is in the frame (`tidied`), so a client can show it once.
3. **A place is one piece**, with room for two more than it had at once in the last seven mornings. An empty one keeps its spot for fourteen.
4. **Done goes to the garden, once.** Nine spots, cleared in the morning.
5. **An Auto that holds nothing** is a small windmill on the slope. The first thing it takes makes it a place.
6. **Off the list for a moment** (a restart, something put away and taken back) keeps its seat until the morning.
7. **Only one walk happens during a day:** a thing whose place became known later, or that the person put in a group, goes there at once.
8. **The first land** gives every place of two or more its ground before anything stands on the meadow, so it starts at the top and has no holes.

A file that is gone, broken or of another rule means a land laid out afresh, never an error. Pictures are kept when they can be read. A changed rule needs no new shape: raise `RULE` in `land.ts` if old tables mean something else to it, and leave it if they don't.

## Which picture

No two on the land have the same shape and colour while another is free. Until a model may say what a thing is about, only a word in its name does, and only one that means little else: "search", "机票". "Book", "key", "table" and "watch" are left out, since they are as often a verb. Anything else is a plain house: it says nothing, where a wrong object would say something untrue.

## The frame

`OnHand.land` (`packages/protocol/src/land.ts`): places, seats, the slope, the garden and what was tidied, by the ids `things` has. **Columns and rows, never a size or a pixel:** how large it is, how many columns fit, and that a phone reads it as one column (`places` is in that order) is the client's. **Only a window that says it shows the land gets it** (`hello.land`, or `land_show` when its switch is pressed), and the land is worked out only then: on a home where nobody shows it there is no land, no file and not a byte more in a frame. A home that knows the land says so in `welcome.can`; at an older one the switch isn't shown. It is a part of On hand of its own, so a thing that changes its state doesn't send the land again (D1095).

## On the Mac

The app draws it itself: one element, a few sheets of pictures, one transform for going near. Checked in a proof on a made-up board, headless, beside the web's shots.

- Nothing is drawn while nothing changes (60 s, no frame).
- Building a frame while going near takes about 0.05 ms and encoding it 0.5 ms. The graphics time was 3.2 ms (95% under 7.1) in the quiet moments of a busy computer. **60 frames a second in a real window is not checked yet.**
- Unpacking one sky took 0.9 s, so it happens in the background with the list shown until it is ready. One sky is in memory at a time.
- The goal: under 150 MB of graphics memory while the page is open (the proof took 165 MB), and nothing once it closes. The way there: the whole land is drawn from one small sheet per sky (34 to 39 MB by the design's count, not measured in the app), and full-size pictures are loaded only for the place that is open.
