// An AI agent's clay coin (tools/art/coins.py, D183): the agent's own mark sculpted as a small clay
// object (Claude Code's starburst, Codex's knot, DeepSeek's whale, pi's blocks, Antigravity's arch,
// Cursor's hexagon, Devin's links, Kimi's K and bubble, OpenCode's frame, Dim's loop, Grok's slashed ring, ACP's three-humped ribbon); an unknown agent
// gets the generic clay token. The agent's name and model are always text beside it; the coin
// never says anything words don't.

/** How a coin moves (D77: clay may move, status and words never): a gentle rock on its base while
 *  that agent is working, a small bob while it waits on you, still otherwise. Reduced motion: still. */
export type CoinMotion = "still" | "working" | "needs_you";

const COINS: Record<string, string> = {
  "claude-code": "claude_code",
  codex: "codex",
  pi: "pi",
  "deepseek-harness": "deepseek_harness",
  antigravity: "antigravity",
  cursor: "cursor",
  devin: "devin",
  kimi: "kimi",
  opencode: "opencode",
  dim: "dim",
  grok: "grok",
  // The Agent Client Protocol's own mark (D760): the coin for any ACP plugin agent that has no
  // icon of its own (a plugin agent looks it up under this key).
  acp: "acp",
};

/** Coins whose clay would vanish on the dark ground have a dark-theme rendition (D213): the same
 *  object in a pale clay (tools/art/coins.py DARK). */
const DARK = new Set(["codex", "cursor", "kimi", "opencode", "grok", "acp"]);

/** The coin's image for an agent; off: signed out or not installed (the same object in grey clay);
 *  dark: the dark theme's rendition, where there is one. A sculpted mark reads at every size it is
 *  drawn (28 points and up, D213), so the size doesn't pick the image. */
/** D760: the installed ACP plugin agents (each computer's, from the devices and agents frames),
 *  which wear ACP's coin when they have none of their own. Learned, never forgotten: an id once an
 *  ACP agent's stays one (a removed one's coin is never drawn again anyway). */
const acpAgents = new Set<string>();
export function noteAcpAgents(ids: string[]): void {
  for (const id of ids) acpAgents.add(id);
}
/** The coin table's key for an agent: its own, else "acp" for an installed ACP plugin agent. */
const coinKey = (harness: string): string => (harness in COINS ? harness : acpAgents.has(harness) ? "acp" : harness);
const coinId = (harness: string): string | undefined => COINS[coinKey(harness)];

export function coinSrc(harness: string, off = false, dark = false): string {
  const id = coinId(harness);
  // The plain clay token is ink clay: in the dark it is always its bone cast, on or off (the off
  // one is greyed by CSS, --faded-art), never the ink one that vanishes on the dark card.
  if (!id) return `app/art/token_ink${dark ? "_dark" : ""}.webp`;
  return `app/art/coin_${id}${off ? "_off" : dark && DARK.has(coinKey(harness)) ? "_dark" : ""}.webp`;
}

/** Ducter's server is away for a moment when it starts anew, and a picture asked for just then would stay blank: asked for again, a few times. */
function again(e: Event): void {
  const img = e.currentTarget as HTMLImageElement;
  const n = Number(img.dataset.again ?? 0);
  if (n >= 5) return;
  img.dataset.again = String(n + 1);
  setTimeout(() => (img.src = img.src), 500 * 2 ** n);
}

/** An agent's coin, only where it stands as an object: 28 points and up (D213). Smaller, beside a
 *  line of text, it reads as an emoji; there the agent's name alone says who. */
export function Coin({ harness, size, off = false, motion = "still" }: { harness: string; size: number; off?: boolean; motion?: CoinMotion }) {
  const known = coinKey(harness) in COINS;
  const m = off ? "still" : motion;
  const dk = known ? !off && DARK.has(coinKey(harness)) : true;
  return (
    <span class={`coin-art${known ? "" : " generic"}${off ? " off" : ""}${dk ? " has-dark" : ""}${m !== "still" ? ` m-${m}` : ""}`} style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true">
      <img src={coinSrc(harness, off)} alt="" width={size} height={size} onError={again} />
      {/* The theme shows one of the two (static/app.css). */}
      {dk && <img class="dk" src={coinSrc(harness, off, true)} alt="" width={size} height={size} onError={again} />}
    </span>
  );
}
