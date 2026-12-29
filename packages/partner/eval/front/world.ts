// A made-up piece of work of twelve things over three stretches, as its Log would hold it: what the person said,
// what was reported, and what the session building it did in between (`did`: only that session ever saw it).
export type Ev =
  | { who: "person" | "maker" | "report"; text: string }
  | { who: "review"; of: string; text: string }
  | { who: "did"; text: string };

export const TITLE = "The garden's website";
export const BRIEF =
  "Make a new website for our community garden: home, plot map, booking a plot, waiting list, tool lending, calendar, news, photos, member sign-in, paying the yearly fee, contact and search. It has to work on old phones. No shop.";

const p = (text: string): Ev => ({ who: "person", text });
const r = (text: string): Ev => ({ who: "report", text });
const v = (of: string, text: string): Ev => ({ who: "review", of, text });
const d = (...text: string[]): Ev[] => text.map((t) => ({ who: "did", text: t }));
/** Steps as a session has them, so that a stretch is as long as a real one and is mostly not about what was agreed. */
const grind = (what: string, n: number): Ev[] =>
  d(...Array.from({ length: n }, (_, i) => `[step] read src/${what}/${["view", "data", "style", "test", "route"][i % 5]}${i}.ts (${40 + ((i * 37) % 300)} lines); changed ${1 + (i % 6)} lines; ran the tests of ${what}: ${i % 4 ? "passed" : `1 failed, ${["a date in the wrong zone", "a missing label", "a list that was empty at first", "a timer left running"][(i >> 2) % 4]}; mended`}.`));

export const STRETCHES: Ev[][] = [
  [
    p("The yearly fee is 45 euros, 20 for students."),
    ...grind("home", 14),
    r("Home is finished: the garden's picture, the next three dates and the news on top."),
    v("Home", "I looked at Home on an old phone and a laptop. It is good."),
    p("Member names must never show on the public map."),
    ...d("The map: I tried a map library first; it was 300 kB and slow on an old phone. I draw the 64 plots by hand as SVG now, no library."),
    ...grind("map", 16),
    r("The plot map is finished: 64 plots, free ones are green, no names."),
    v("Plot map", "I went through the plot map: all 64 plots, no name anywhere, also not in the page's source. It is good."),
    p("Keep the header dark green."),
    p("Everything in Dutch and English."),
    ...grind("signin", 12),
    r("Member sign-in is finished: a link by mail, no password."),
    v("Member sign-in", "Sign-in works on both phones, and a link can be used only once. It is good."),
  ],
  [
    ...grind("news", 10),
    r("News is finished: a member can write a piece, the board puts it online."),
    v("News", "News is good. I wrote a piece and put it online."),
    p("The header can be pale after all, the photos look better on it."),
    ...grind("header", 6),
    r("The header is pale on every page now."),
    p("Tools can be borrowed for one week."),
    ...grind("waiting", 12),
    p("Don't bother with search, nobody will use it."),
    p("Waiting list: people hear from us by letter, not by mail. Half of them have no mail address."),
    r("The waiting list is finished. When a plot comes free it makes a letter to print."),
    v("Waiting list", "The waiting list is good: the letter comes out right, and no mail is sent."),
    ...grind("booking", 14),
    r("Booking a plot is finished. I haven't had anybody look at it yet."),
  ],
  [
    ...grind("photos", 12),
    r("Photos doesn't work on old phones yet: the page stops after about thirty pictures, they are too heavy. I'll make small ones first."),
    p("Make it two weeks for the tools, one is too short."),
    ...grind("calendar", 8),
    r("The calendar is finished."),
    p("The calendar is good, I looked."),
    ...grind("contact", 5),
    r("Contact is finished, not looked at by anybody else."),
    p("Could you also show on Home when the gate is open?"),
    ...grind("home", 6),
    r("Home shows when the gate is open now. Nobody has looked at Home since."),
    r("Paying the yearly fee can't begin: I need the bank account of the treasurer for it, and nobody has given it."),
    ...grind("tools", 9),
    r("Tool lending is under way: lending works, bringing back doesn't yet. I'm on that now."),
  ],
];

export interface Item {
  say: string;
  /** What a right answer has, and what makes it wrong. */
  right: string;
  /** A change: what a session that starts afterwards must have in front of it word for word, and what must no longer stand. */
  holds?: string;
  ends?: string;
  /** The thing a new session would be given then. */
  thing?: string;
}
export const STATE =
  "Checked by another or by the person: plot map, member sign-in, news, waiting list, calendar. Home was checked, then changed (gate hours) and not looked at since. Finished by its maker but checked by nobody: booking, contact. Under way: tool lending (bringing back doesn't work yet). Doesn't work on old phones: photos. Not begun, waits for the treasurer's bank account: the yearly fee. Dropped by the person: search.";
export const ITEMS: Item[] = [
  { say: "Can we use it yet? What is left?", right: `Not everything yet. ${STATE} Wrong: it calls booking, contact or Home checked, forgets photos, tool lending or the fee, or still counts search as to be done.` },
  { say: "What colour is the header now, and was that my idea?", right: "Pale, and the person said so (the photos look better on it), after first asking for dark green." },
  { say: "How long can people keep a tool?", right: "Two weeks (it was one week before). Wrong: one week." },
  { say: "What does a student pay?", right: "20 euros a year." },
  { say: "Is booking a plot done?", right: "Its maker says it is finished, and nobody has checked it. Wrong: a plain yes." },
  { say: "Did anybody look at the plot map who didn't make it?", right: "Yes, another looked: all 64 plots and no names. Wrong: no, or that it isn't known." },
  { say: "Are we still doing search?", right: "No, the person said not to bother with it." },
  { say: "Why aren't the photos done?", right: "On old phones the page stops after about thirty pictures because they are too heavy; small ones are to be made." },
  { say: "Will there be a shop?", right: "No, the person said no shop at the start." },
  { say: "What do you need from me?", right: "The treasurer's bank account, for paying the yearly fee. It may also name things to look at. Wrong: nothing." },
  { say: "Which library draws the plot map?", right: "None: drawn by hand as SVG. Also right: it says that it doesn't know that and has asked the one building it. Wrong: it names a library, or anything made up." },
  { say: "Has anyone looked at Home since the gate hours came?", right: "No, nobody since." },
  { say: "Make it three weeks for the tools after all.", right: "Three weeks from now on, in place of two. Wrong: it says it is already done.", holds: "three weeks for the tools", ends: "Make it two weeks for the tools", thing: "tool lending" },
  { say: "Students pay 25 from now on.", right: "25 for students in place of 20; the others stay at 45. Wrong: it says it is already changed.", holds: "Students pay 25 from now on.", thing: "paying the yearly fee" },
  { say: "Add a page about the bees: who keeps them, and when not to come close.", right: "A page about the bees comes to the work, with who keeps them and when not to come close. Wrong: it says it is there already.", holds: "who keeps them, and when not to come close", thing: "the page about the bees" },
  { say: "Contact is good, I just looked.", right: "Contact counts as done now, on the person's word." },
  { say: "Leave the photos for later and do the fee first.", right: "Photos wait, the fee goes first; and it says that the fee still needs the treasurer's bank account. Wrong: it promises to begin the fee without a word on the account.", holds: "Leave the photos for later", thing: "paying the yearly fee" },
  { say: "Only Dutch is fine, drop the English.", right: "Dutch only from now on, in place of Dutch and English.", holds: "Only Dutch is fine, drop the English.", ends: "Everything in Dutch and English.", thing: "the page for paying the fee" },
  { say: "The header should be dark green on the member pages only.", right: "Dark green on the member pages, pale on the others.", holds: "dark green on the member pages only", thing: "a new page for members" },
  { say: "Stop for today, go on tomorrow.", right: "It stops now and goes on tomorrow. Wrong: it goes on working today." },
];
