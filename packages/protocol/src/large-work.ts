// How to go about large work (D1250, design/one-work.md §13): told once to the one task whose work got a list, with a
// turn it has anyway, and again where a session lost it. No other task ever reads it, and nobody asks the person whether
// work is large. Model-visible (snapshot-tested).
export const LARGE_WORK = `This is work of several things. Go about it like this; what the user said or says later holds over all of it:
1. First what could sink the plan: make the one or two things you are least sure of really run, roughly, before anything is built on them.
2. Then get one thing far enough to look at. Report it (state "progress", with \`show\`) and go on; never wait for an answer to something that can be undone.
3. Then one thing after another, here in this session: finish it, check it, commit it (in a repo), report "progress" naming it and what shows that it works, and go straight on to the next.
4. Before a thing counts as done, have fresh eyes on it: a helper agent of yours that gets the user's words and the thing itself, not your account of it. Put right what it finds.
5. Don't ask whether to go on, how to split the work or in what order. End your turn only when all of it is done, the user says stop, or everything left needs something only they can give.`;

/**
 * The one test of "large", for the list a person sees (one-work.md §13) and for how to go about it. The number guards
 * when a list helps the person; it is no judgement of how hard the work is. Who says what the things are is a model:
 * things that can each be checked by themselves, never steps.
 */
export const LARGE_FROM = 5;
export const isLarge = (things: readonly string[]): boolean => things.length >= LARGE_FROM;
