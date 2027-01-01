# The land: the same things, each in a spot of its own (D1288)

**Status:** the home's side, the web's (phone and wide) and the Mac's are built, behind today's Tasks: a preview, off until a person presses 看地图 / Show the map on that device. The Mac's was never seen in a running app (On the Mac, below). No one's default changes until the author has used it on their own work.

**Who and what for.** Somebody with twenty things open who looks at Tasks and doesn't know what is going on. A list makes them read; a place they know makes them look: that lantern has stood there since Monday, and it is lit. That only works if nothing wanders, so the whole of this note is about staying put.

## What the home keeps

One land for all of a person's devices, in `land.json` in the data folder:

- **who stands where** (`land-rule.ts`): three columns of rows, a table of places and seats. It is never worked out again from what is on hand;
- **what each thing wears** (`land-looks.ts`): one picture, given when it arrives and kept;
- **which ground each place has, and which landmark**: two names, given once from the pictures there are (`land-names.json`). No two neighbours have the same ground while another is free; grounds are dealt again only in the morning. An Auto's place wishes for straw and has its windmill for a landmark;
- **the day it was last tidied**, and what moved then.

What a thing is, how it stands, what it asks and which place it belongs to are not kept here. They are `OnHand.things` (D1259, D1286, D1287), and the land is brought up to date from them each time On hand goes to a window that shows it. So it reads nothing of the Log (D1279), and nothing is said twice.

## The rule

1. **During a day nothing that stands ever moves.** A new thing takes its place's first free seat, the row beneath if that is open, else a spot on the open meadow until the morning.
2. **Morning is the first time a person opens the page on a new day** (`things_look` from a window that shows the land), never midnight while they look. Places with two or more things on the meadow, and a group with one, get their ground; what stood away walks home, or into the meadow when it belongs to no place on the land any more; at most two places without room get some. What moved is in the frame (`tidied`), so a client can show it once.
3. **A place is one piece**, with room for two more than it had at once in the last seven mornings. An empty one keeps its spot for fourteen.
4. **Done goes to the garden, once.** Nine spots, cleared in the morning.
5. **An Auto that holds nothing** is a small windmill on the slope. The first thing it takes makes it a place.
6. **Off the list for a moment** (a restart, something put away and taken back) keeps its seat until the morning.
7. **Only one walk happens during a day:** a thing whose place became known later, or that the person put in a group or took out of one, goes there at once. Any other change of place waits for the morning (D1290).
8. **The first land** gives every place of two or more, and every group, its ground before anything stands on the meadow, so it starts at the top and has no holes.

A file that is gone, broken or of another rule means a land laid out afresh, never an error. Pictures are kept when they can be read. A changed rule needs no new shape: raise `RULE` in `land.ts` if old tables mean something else to it, and leave it if they don't.

## Which picture

No two on the land have the same shape and colour while another is free. Until a model may say what a thing is about, only a word in its name does, and only one that means little else: "search", "机票". "Book", "key", "table" and "watch" are left out, since they are as often a verb. Anything else is a plain house: it says nothing, where a wrong object would say something untrue. No tablet with a first word on it either: its name stands under it. Of the plain houses a thing gets the one there is least of: that very house, then its shape beside it, its shape anywhere, its colour beside it (`plain` in the pictures' index names the kinds).

## The frame

`OnHand.land` (`packages/protocol/src/land.ts`): places, seats, the slope, the garden and what was tidied, by the ids `things` has. **Columns and rows, never a size or a pixel:** how large it is, how many columns fit, and that a phone reads it as one column (`places` is in that order) is the client's. **Only a window that says it shows the land gets it** (`hello.land`, or `land_show` when its switch is pressed), and the land is worked out only then: on a home where nobody shows it there is no land, no file and not a byte more in a frame. A home that knows the land says so in `welcome.can`; at an older one the switch isn't shown. It is a part of On hand of its own, so a thing that changes its state doesn't send the land again (D1095).

## The pictures

They are data. `bun scripts/land-pack.ts <folder>` takes a new set in: the pictures and their index go to `apps/web/static/land/`, the names to the home, the list of files to the binary. New pictures, sizes or grounds change no code. A home that knows a name this page has no picture for gets a plain house, some ground, some landmark.

**The land out of focus** (D1294, `scripts/land-soft.py`; `land-pack.ts --soft` makes it again for the set there is): one picture a sky, about 110 KB, with every sheet and every ground ten times smaller. The index says where each lies. Whatever isn't here yet is drawn from it, in its own place and at its own size, and the sharp picture comes over it in under half a second. So the land is whole from its first frame and nothing on it moves when a picture arrives.

**It comes at once.** What stands on the page the moment it is asked for, in this order: the ground and its light (colours, no file), then every place, name, state and the question's card over the land out of focus, then the pictures, side by side, from what asks first outward. A page left for another one comes back in its first frame at the same spot, near the same place. For who has the map on, its pictures are fetched in a quiet moment on any page.

| Sixty things, 1400 by 900 (2027-01-01, a busy computer) | Before | Names, states and shapes | Every picture |
|---|---|---|---|
| Mac, first look ever | 17.4 s of the list (home 200 ms away) | 22 ms | 0.2 s |
| Mac, a set the app doesn't have, home 200 ms away | 17.4 s | 0.3 s | 2.2 s |
| Mac, looked at before | 1.05 s, at every return | 17 ms | 62 ms; made ready behind: at once |
| Web, first look, 200 ms and 20 Mbit | 3.2 s of the list | 0.1 to 0.15 s | 2.9 s |
| Web, after a reload | 0.44 s | 71 ms | 0.34 s |
| Back from another page | Mac 1.05 s | the first frame | the first frame |

## On the web and the phone

`apps/web/src/land/`: `scene.ts` works out where everything is on the page from the home's table and the window's size (pure, tested without a browser), `land.tsx` draws it with the browser's own elements.

- **The switch** stands in the bar of Tasks: 看地图 / Show the map, 看列表 / Show the list, remembered on that device. A home that has no land isn't offered it. The sidebar and every opened task are the same on both. All tasks narrowed to one project, and an Auto's page, stay as they were.
- **It fits what stands on it** (`plan.ts`). As few columns and as large as fits the window: one column or two right of the river, up to 62 px a unit (near is about as large), centred, with what is done today and the partner at the lower edge. One thing stands large in the middle; nothing on hand is the partner at rest, one line and New task. Chosen when the page opens and when the window changes. While somebody looks nothing that stands is moved: a new thing takes the first open spot of its place or stands beneath, one that goes leaves its spot open. What stands in no place has fixed spots in its row, the first in the middle, so a second one moves nobody. A place that gains a row pushes what is below it, and the page scrolls by as much, so what is looked at stays under the eye. Opened again it is shown as it was while that still fits.
- **A place's name** is the most important one: two lines and more width than a thing's, up to the words beside it.
- **Every thing has its name under it**, two lines at most, broken and cut where a word ends, and how it stands beneath where there is room: up to 20 things at every width, though the page gets longer for it. Above 20 a wide page is the home's own three columns and a phone one column of small things: names of what stands alone and of what asks (by its place), the others on hover, by a key and near. **What asks is the last to be cut**: its plate takes the ground its neighbours leave, then a smaller letter, but only where that says more. A name that stands alone has two lines ("Write the…" tells nobody anything), and each row that no place holds is as much deeper; which rows those are is settled when the page opens.
- **Press a thing** that has its name and today's opened task opens over the map (below). One without: its place comes near first. A landmark always goes near. By a key or a screen reader the first press opens it. Near, the place's counts stay under its name. Escape, or 整张地图 / Whole map, goes back.
- **A task over the map** (D1297, `land-task.tsx`): the opened task itself, talk, question and composer, in a panel at the right: half the map wide, 420 to 640. Under 700 it is a sheet to 28 px under the bar.
  - *In and out:* empty paper grows out of the house, and the words come as it settles, readable in about 0.27 s; out, the words go first, then the paper goes back into the house. The sheet rises and falls. Nobody's words are ever drawn small. Reduced motion: it stands there.
  - *The map stays as it was.* It glides aside only when the house would lie under the panel, and rolls only when the house is out of sight; on the way out it goes back to where it was, unless somebody rolled it meanwhile. Its ground goes on past the edge. The title stays where it is, with the counts that fit whole; the question's card and the partner who holds it are the window's, not the map's: away while a task is open, and back where they stand only once the paper is gone and the map is still, so no Go ever moves under a finger; news of others is said at the lower left, on a phone by the land itself when it is back. The open house says its name, and the name has an edge.
  - *The house and the panel say the same.* The panel's name is the house's (`houseName`), the whole title on hover. A press opens what asks, else the work itself; when that is done or waiting while another part of it is under way, as the house says, it opens that part under its own name (`taskOf`, the Mac's `thingTask`).
  - *Another thing pressed* changes what the panel holds. The same one again, the ground, Escape, the cross, the browser's and the phone's Back close it. A drag on the map doesn't.
  - *The sheet* is pulled down by its bar, or by its content from the very top; never while somebody types or has words selected. A swipe from the edge moves the sheet, not the page.
  - *整页打开 / Open as a page* makes the same paper the page, with the workbench (opening the workbench does it by itself); 回到地图 / Back to the map leads back into the panel, at every width. Half a sentence survives all of it. `#task=<id>/map` and `/map-page` are the two addresses, so a reload stands in the same place.
  - Beside the map, a row of the sidebar opens the same way. With the list nothing changes.
- **At a glance** (D1290): what is at work is lit, with its worker and smoke that moves; what asks is lit with its hand sign, in the asking colour (the ? pin stands only over what has no name shown: a mill, a thing in a crowded place on a wide page; on a phone the hand sign alone says it); what waits for something outside has its shutters closed (`t/…-rest`, laid over a plain house) and stands as in a cloud's shade, its name read and not called out. All keep one size, so nothing grows in its place when it starts. Under a name with no room for the whole line only the state is said (在等 / Waiting).
- **The numbers are what stands there.** Each number at the top counts things on the land in that state, and Autos at work; what needs the person is the home's one answer (D1289), the same number as the list. An Auto that asks or works shows it at its mill; the partner's own question is with the partner. 还有 n 个 / n more on the card turns to the next, so each is one press away. An Auto between rounds is counted by none of them.
- **What needs the person** comes in the list's order, and 下一个 / Next goes to the same one first. The partner holds the first one up beside its question, and the card is the task's own (`DecisionBody`), whole: what it asks, every way to answer it, a key's field, a payment's facts. The list's row only offers a Go that needs no reading (D1154); here everything there is to read stands with it. Its name leads to the task; what asks without a question (a step only the person can take) has 打开看看 / Take a look, as its row in the list only opens it. A card taller than the open ground stands at the page's edge, and what it covers scrolls clear.
- **Under a finger** (D1295). Held to: it is one picture that a hand moves, never words laid on a game.
  - *The bar lies in the sky.* On a phone Tasks' bar has no ground of its own: the land runs under it, up to the screen's edge, in the air's colour, and what goes under it goes into mist. The page behind never scrolls.
  - *Both ends are made.* Pulling is the system's own, with its weight. What it uncovers stands still behind the land: further hills in mist above, more meadow below, and the land's own edge fades there, so there is no seam and no paper.
  - *Near and back are one camera* (`Trip`), 0 far to 1 near. The place's own ground is the same meadow drawn larger (`scene.aim`), so ground and houses move by one map; what stands elsewhere fades with it, and the near drawing is in its place before it is seen. Words go first and come last: none is there twice, or drawn at a size between. The place stands in the middle of what is free. A place that has other columns near never slides houses through each other. The camera can be held at any point and turned round.
  - *Two fingers, and two taps.* A pinch on a place goes near under the fingers, a pinch together goes back; a double tap on open ground does the same. On a wide page a pinch gives a little and decides when it is let go. There is no free zoom: two distances are what there is to see.
  - *The question is a tray* with two places: up, and down to its name and the first line. It follows the finger from the first pixels, gives past its ends, is caught in flight and leaves with the finger's speed (`slide.ts`, the one piece of drag code: a task over the land closes by it too). Its grip is there in both places; down, the line ends with … at a word's end where more follows. One that would leave the land less than half of the screen starts down. The partner looks over its edge, at the left or the right, only where no name and nothing that asks is under it; else it goes down behind the edge, and comes back when the land has come to rest.
  - *A press is on the thing itself:* within a frame it gives, its name with it.
- **Timing: one small set** (`slide.ts` and `--t-land`, `--land-ease`; the Mac takes the same). A press 70 ms in, 220 ms back. What comes or goes, 160 to 220 ms. What moves across the land, 420 ms on `cubic-bezier(.22,.8,.2,1)`. With a finger's speed in it, a spring that never swings back, as long. Smoke 7 to 10 s and helpers 4.2 to 7.2 s, each its own by its id, so no two keep the same beat. Momentum is the system's. Reduced motion: things are where they go at once.
- **Names are written on the ground**, in a patch of light in that ground's own colour with no edge (`--name-meadow`, `--name-sand` and so on; at night the night's). Only a place's name, what asks, what is pointed at, Auto and a cause have a plate. A place's plate is never orange: what asks says it. How a thing stands is said in the soft ink, not the pale one. Every name has 4.5:1 or more on every ground, day and night, measured from the pixels. Sizes: a thing `--sm`, how it stands `--xs`, a place `--body`, near `--t20` (a long word is said at `--sm` before it is broken).
- **On a phone** four mills stand for all Autos, those that ask or work first, with how many there are on the sign; it leads to all of them. The question's card stands at the lower edge with the partner looking over it. The land never moves for it (on a wide, crowded page only the rows right under the card make way for a tall one, and keep that room while the page is open), it only gets room below its end: the card's while it is up, one line's once it is down. Pulled down, near a place, or come while the page was touched in the last 1.5 s, it shows its name and the question's first line there; a press or a pull calls it up. Its buttons answer once it has stood for a moment.
- **The question that is up stays** (D1291, 6–7) until it is answered, put off, gone, or turned to the next. One that comes meanwhile raises 还有 n 个 / n more and lifts its flag where it stands; what is being typed keeps its words and the keyboard, and typing counts as a hand on the page. A press answers only the question that was under it, and none where another stood in the last 600 ms: `ask-guard.ts`, the same for the list, the conversation, the opened task and here (the Mac's: `askplace.go`). A press that didn't count is seen and said: a ring on the question it fell on for 1.6 s and one line. The buttons aren't dimmed meanwhile, or every row that comes in would make the whole list blink.
- **The sky** is the theme's: day on the light paper, night on the dark. Never the hour.
- **For a key and VoiceOver** it is a plain ordered list of buttons: each place, then its things, with their words. The pictures say nothing.
- **The link is down:** the last land stands, and the line at the top says so. **A picture can't be had:** its things stay out of focus, and it is asked for again every 20 s. Only when the index or the land out of focus can't be had within 8 s is it the list, with a word why, said once; the map returns when they are here, never under somebody's typing.
- **Moments** (`moments.ts`, D1291). The page already stands as it should; what plays begins at how it looked and ends there, so any press, scroll or key ends it at once and the land is right.
  - *A question:* the thing leaps into the partner's hand, the partner hops from where it rested, and only then the card opens beside it. At a phone's edge the partner comes up with the card. In somebody's hands it stays the line at the edge.
  - *Finished:* the thing gives a hop, its helper carries it along the lanes to the garden, and flowers come up round it. A garden out of sight: it walks off towards it. Never over water: from beyond the river only the last steps are seen.
  - *One at a time.* The first question outranks, then one thing finished. What came with it, or while it plays, settles without moving, and one line counts all of it (做完了 10 个 / 10 are done). After one the land is quiet for 8 s; with a hand on the page nothing plays. An Auto's rounds are never told, only its questions; questions alone are said by the card and the title, not by the line.
  - *Where the line stands.* In the middle of the sky on a wide page. On a phone it takes the place of the counts under the title, so it lies on no roof; scrolled down or near a place it has a plate of its own at the top. A number never parts from its words.
  - *While you were away.* Each device keeps what it last saw (ids and states, no names) and tells the difference once, in one line, on coming back; "while you were away" from five minutes on. In a window nobody sees nothing plays.
  - *The list beside it.* Cards and things come in one frame from the home, so the sidebar and the land change together.
  - *Dusk and dawn:* only when the theme turns. The light goes, the pictures change at its deepest, and the windows come on one after another. *Near:* the light leans in, and who is at work there gives one small hop.
  - Reduced motion: none of it moves; the line is still said.
- **Not in the first version:** a new thing fades in where it belongs, though the line names it (its walk from the partner is drawn and follows); a question answered has no moment of its own (the card goes and the thing goes on where it stands); no bridge over the river.

## On the Mac

The app draws it itself: one element, a few sheets of pictures, one transform for going near. Checked in a proof on a made-up board, headless, beside the web's shots.

Measured with sixty things at 1400 by 900, twice the pixels, drawn by the framework's own Metal renderer into a texture with no window, on a busy computer (2027-01-01):

| | Page | Graphics card, per frame | Graphics memory (the list alone: 25 MB) | Pixels in the app's memory |
|---|---|---|---|---|
| At rest | no frame | none | 119 MB, 24 MB after two still seconds | 94 MB |
| Going near and back | under 4 ms | 3 ms, at most 13 | 131 MB | up to 134 MB |
| The night coming in | under 4 ms | 1 to 5 ms, at most 7 | 235 MB at its end, then as at rest | 102 MB |
| The list again | | | 25 MB | none |

- Nothing is drawn while nothing changes (30 s, no frame).
- **The app brings the pictures** (`scripts/make-app.sh` copies `apps/web/static/land` into it: 14 MB, 11.5 MB more in the disk image; the repo keeps one copy). Only one it doesn't know by name and version is asked of the home. A build without them, Windows for now, fetches them once.
- **Unpacked once, then only mapped.** A sheet is kept on disk as it lies in memory (`landpix.go`, beside this Mac's copies of the home's files), so it opens without unpacking and its memory is the system's to take back. At most 400 MB, the longest unused goes first; what another version was called goes when the set changes. A file is put in place whole and never written again, so the system may empty the folder while the map is shown.
- **Left, it stays for fifteen minutes** as it was, so coming back is the next frame. After that the arrangement and its textures go; the files stay.
- The pixels stay in reach while the page is open: a window gives its textures back after two still seconds, and unpacking them again stopped the page for 0.8 s.
- The moments are the web's, played by the frame clock and checked against the web's own ways to the garden (`scripts/land-scenes.ts`). A press or a scroll ends one. The line is also announced to VoiceOver.
- **Dusk is the Mac's own.** It can hold two skies for a moment, so the light never goes out: the next sky's pictures are unpacked behind the one that is shown, then the night comes in over the day, house on house, for a second and a half, and then the lamps come on one by one. No colour is laid over it: a warm tint took a quarter of the houses below 70% of their contrast. Without it their median stays at 90% or more, and about one spot in fifteen, where the shadows change sides, dips just under 70%.
- `TestLandWeighs` counts the pictures and times a page of sixty on every run.
- **A task over the map** (D1297, `landtask.go`) is the web's, with what the Mac has of its own: the route stays the opened task's, so the menu, its keys, Find and ⌘[ work as on its page, and side by side makes it the page first. Under 700 the panel has the map's whole width, 12 from each edge; there is no sheet to pull. A window that starts again starts where it always did, on the map itself. A work that became the page by itself, for its list, goes from *Back to the map* straight to the map. Once the map is chosen the home tells this Mac what stands on it on every page (D1310), so every way back finds it there.
- **Never seen in a running app:** the graphics memory and the frames a second of a real window (the numbers above are the renderer's, without a window, a display or the system's own compositing), and VoiceOver by ear (tests read what each house is called and what is announced).
