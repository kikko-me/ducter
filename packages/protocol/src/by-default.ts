// D1254: what a task hears when nobody answered and its default was taken (model-visible). It once read "User says
// Go", and the task's report then said "on your confirmation". Nobody confirmed anything, and it says so.
const HEAD = "No answer came from the user in time";
const LEAVE = "Nobody confirmed this. It covers only that one thing and is no permission of the user's for anything further: whatever sends, pushes, publishes, merges, deploys or deletes something still asks. In your report, say it went ahead by default because no answer came; never say the user agreed or confirmed.";
const line = (s: string) => s.replace(/\s+/g, " ").trim();

/** The question's own default. */
export const defaultText = (goLabel: string): string => `${HEAD}, so Ducter took your question's own default: ${line(goLabel)}\n${LEAVE} Go on with it.`;
/** One the stand-in took for them (D967), which rests on no words of theirs. */
export const standInDefaultText = (answer: string): string => `${HEAD}, so Ducter took a step that can be undone: ${line(answer)}\n${LEAVE} It is labeled so where it shows, and they can take it back; if they do, you'll be told. Go on with it.`;
/** What was taken, read back from either; undefined for anything else. The Go port: views/transcript.go. */
export const defaultTold = (text: string): string | undefined => /^No answer came from the user in time, so Ducter took [^:\n]+: ([^\n]+)/.exec(text.trim())?.[1]!.trim();
