# The AI agents' coins: each agent's own mark, in clay

Each AI agent Ducter works with has its own coin: the agent's real mark, sculpted as a small
puffy clay object in Ducter's clay style (D183). The author's call (2026-11-10): "给 codex、
deepseek 和 claude code 也画粘土，不用在乎商标。我们只是小项目". The coin says which product
does a task, in the same way the product's name beside it does; nothing on it says or implies
that the owner endorses or partners with Ducter.

| Agent | The mark the coin is sculpted from | Reference used (downloaded, never committed) |
|---|---|---|
| Claude Code | Anthropic's Claude starburst, terracotta `#D97757` | Wikimedia Commons, `Claude_AI_symbol.svg` |
| Codex | OpenAI's mark, the six-band woven knot (Codex is OpenAI's agent; the author chose it over the Codex cloud), in charcoal clay | LobeHub icons (`@lobehub/icons-static-png@1.75.0`, `light/openai.png`) |
| DeepSeek Harness | DeepSeek's whale, `#4D6BFE` | LobeHub icons, `deepseek-color.svg` (the same whale as `deepseek-ai`'s GitHub avatar) |
| pi | pi's four-block logo (salmon, teal, butter) | pi's press kit, <https://pi.dev/logo.svg> |
| Antigravity (D416) | Google Antigravity's arch, its yellow-green, coral and blue blend into pale-blue feet | OAR 0.124 `assets/brands/antigravity.svg` (LobeHub lobe-icons `antigravity-color`), rendered with `rsvg-convert`; picked from two renders (the other added a hole the mark doesn't have; both in `.shots/antigravity/coin-raw/`) |
| Cursor (D600) | Cursor's hexagon with its three-armed Y opening, in ink | `apps/web/src/brand/cursor.svg` (the repo's file, its header naming LobeHub icons 1.75.0 `cursor.svg`, <https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.75.0/icons/cursor.svg>), rendered with `rsvg-convert`; picked from two renders (the other opened the mark into a funnel and lost the Y; both in `.shots/agent-coins/new/`) |
| Devin CLI (D600) | Cognition's Devin mark, three interlocking hexagonal links in blue, green and cyan | LobeHub icons **1.106.0**, `devin-color.svg`, <https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.106.0/icons/devin-color.svg>, rendered with `rsvg-convert` (1.75.0 has no Devin mark); picked from two renders (the other lost the dumbbell waists; both in `.shots/agent-coins/new/`) |
| Kimi Code CLI (D600) | Moonshot AI's Kimi mark, the K and its blue speech bubble | LobeHub icons **1.75.0**, `kimi-color.svg`, <https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.75.0/icons/kimi-color.svg>, rendered with `rsvg-convert`; picked from two renders (the other curled the K into a hook and gave the bubble no tail; both in `.shots/agent-coins/new/`) |
| OpenCode (D600) | OpenCode's mark, the tall rectangular frame with its window | LobeHub icons **1.106.0**, `opencode.svg`, <https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.106.0/icons/opencode.svg>, rendered with `rsvg-convert` (1.75.0 has no OpenCode mark); picked from two renders (the other came out a thin, tilted frame; both in `.shots/agent-coins/new/`) |
| Dim (D625) | DimAgent's mark, the green open loop with its round-headed pin rising inside and joined at the lower right | arcships/dim at `c6d0c834`, `web/src/components/BrandMark.vue` (the 45:32 path; the same mark as `web/index.html`'s favicon, white on Dim green `#70C70E`), <https://github.com/arcships/dim/blob/c6d0c834bbae7c14436ef3aeb410b40ab1c4b79c/web/src/components/BrandMark.vue>, rendered with `rsvg-convert`; picked `dim3-a` after the first pair read as a tilted hoop, from seven face-on re-renders (`dim3-a`'s silhouette overlays the 45:32 path; the others added a second hanging ball at the pin, zoomed in too far, or tilted the ring; all in `.shots/agent-coins/dim/`) |
| Grok Build (D1313) | xAI's Grok mark, the ring cut by its long slash, in ink clay, with a bone `_dark` cast | LobeHub icons **1.106.0**, `grok.svg`, <https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.106.0/icons/grok.svg>; sculpted by `tools/art/puff.py` from the mark's own outline, with no image model, and lit to match Cursor's, Codex's and OpenCode's coins. Plumped once more after the first read thin at 28 px |
| ACP plugin agent (D760; key `acp`, the coin for any agent plugged in over the Agent Client Protocol that has no icon of its own) | the Agent Client Protocol's own mark: one ink ribbon drawing three rounded triangles on a baseline (the a, the c's cut hook, the p's slanted descender), in ink clay, with a bone `_dark` cast | `agentclientprotocol/agent-client-protocol` at `927e3186`, `docs/logo/light.svg` (the mark agentclientprotocol.com serves as its logo; `docs/assets/acp-docs-logo-mark.webp` is the same mark), <https://github.com/agentclientprotocol/agent-client-protocol/blob/927e31867b31b1e3c961c7edee7e3680b90be718/docs/logo/light.svg>, rendered with `rsvg-convert`; picked `2pb` (`gemini-3-pro-image`) from twelve renders in two rounds on `gemini-3.1-flash-image` and `gemini-3-pro-image`: the first round's faithful tube was too thin to carry weight at 28 px, so the second asked for a plumper tube with the windows and slanted cuts kept; the others puffed the windows shut, curled the c's hook into a ball or rounded off the cuts (all in `.shots/agent-coins/acp/`, sheets `sheet-0.96.png` and `final-sheet@2x.png`). The mark is about 2.5:1, so in the square coin it is low and wide: the same clay and light as the family, less mass at 28 px than a square mark; it fills the whole width (`0.96`) to keep its height |

### The public sites' coins (D1070)

The sites Ducter reads for the person (Settings › Plugins › Sites) get coins too, made the same way, shown at 40 in the tile column instead of a coloured letter tile.

| Site | The mark the coin is sculpted from | Reference used |
|---|---|---|
| X (`x`, site `x-public`) | X's mark: the wide slotted stroke and the thin crossing stroke, in ink clay, with a bone `_dark` cast | Simple Icons 13.21.0 (CC0) `x.svg`, filled `#111111`, rendered with `rsvg-convert`; picked `a` of two `gemini-3-pro-image` renders (`b` was more faithful in stroke weight but thinner at 28 px) |
| Hacker News (`hackernews`) | Y Combinator's white Y on its orange square, as a white clay Y raised on an orange clay cushion | Simple Icons 13.21.0 (CC0) `ycombinator.svg`, `#FF6600`; picked `a` of two renders (plumper Y) |

No `_off` cast: a site is installed or not, never signed out.

## What the earlier rule was, and what changed

Until D183 the coins followed each owner's terms, read 2026-11-10 (D146): Anthropic's
trademark guidelines allow its marks only with prior approval; DeepSeek's Terms of Use §5.2
forbid its marks and logo without permission; OpenAI publishes no Codex logo file and its brand
page could not be read; pi's press kit offers its logo. So only pi's coin carried a logo, flat
and unaltered, and the other three carried their names. The author weighed that and chose the
marks: a small open-source project, the marks used only to say which agent is which, next to
its name. The terms are unchanged; if an owner objects, its coin goes back to the plain clay
token (`token_ink`) with the name beside it, a one-line change in each client's coin table.

## How to make or remake a coin

1. Put the owner's mark, rendered flat on white at 512 px, in `design/art/assets/marks/`
   (gitignored) as `claude.png`, `codex.png`, `deepseek.png`, `pi.png`, `antigravity.png`,
   `cursor.png`, `devin.png`, `kimi.png`, `opencode.png`, `dim.png`, `acp.png`.
2. Generate from `design/art/assets/batch_coins.json` (style `prompts/_style_coins.md`, one
   prompt per coin, the mark as the first reference, the clay token and the clay character for
   the style); keep the raw renders in `.shots/` and pick by putting them side by side at 20–96
   px on Pebble light and dark.
3. Cut out with `swift design/art/assets/tools/cut.swift <in> <out>` (Vision keeps only one
   piece: for a mark in separate pieces, like pi's, run it again with the found piece painted
   out and add the second piece).
4. `python3 tools/art/coins.py master <id> <cut.png> [#tone]` makes the master in
   `design/art/assets/alpha/coin_<id>.png` (background un-mixed from the edge, trimmed,
   squared; `#tone` moves a render that came out off the mark's colour back to it), then
   `python3 tools/art/coins.py` writes every size the apps load, and
   `node apps/site/scripts/art.mjs` (in `apps/site`) the site's.

## Products' own marks in the tile column (D314)

Where a row is about another company's product, it shows that product's own mark, the way the
coins show the agents': to say which product it is, next to its name, never to imply the owner
endorses Ducter. The marks are the owners' own paths, unaltered (no redrawing, recolouring,
stretching or effects), at 24 on the small white clay tile, so each keeps the clear space its
guidelines ask for. Ink parts are `currentColor`: the theme's ink, near-black on light and bone on
dark, as the owners' own light and dark marks (GitHub, OOMOL, Tuwa's t, Cursor, Cline, Windsurf).

| Mark | Source of the paths | Colours |
|---|---|---|
| Telegram | Simple Icons 13.21.0 (CC0), split into the circle and the plane | Telegram's blue gradient `#2AABEE` → `#229ED9`, the plane white |
| 飞书 / Lark (D686, Chat apps and Accounts) | the product's own 256 px favicon (feishu.cn; larksuite.com's is the same mark), traced to three paths, the set's 24 viewBox | Feishu blue `#3370FF`, its teal `#00D6B9`, its navy `#133C9A` |
| 钉钉 / DingTalk (D687, research/252; Chat apps and Accounts) | the product's own 444 px favicon (dingtalk.com), traced to two paths, the set's 24 viewBox | DingTalk blue `#005FFF`, the wing white |
| 企业微信 / WeCom (D687, research/252; Chat apps and Accounts) | the product's own 120 px share logo (work.weixin.qq.com; its favicon is the same mark), traced to four paths, the set's 24 viewBox | WeCom blue `#0082EF`, its green `#2CB800`, its yellow `#FFCC00`, its orange `#FB6500` |
| Slack | Simple Icons, its eight pieces | the four Slack colours (slack.com media kit) |
| Messages (iMessage) | Simple Icons, split into the square and the bubble | Apple's system green `#34C759`, the bubble white |
| WeChat | Simple Icons | WeChat green `#07C160` |
| Gmail | Google's 2020 Gmail icon (five paths) | its five colours |
| Google Calendar | Simple Icons, on a white page | Google blue `#4285F4` |
| Google Drive (D1212, backup places) | Google's 2020 Drive icon (six paths, Wikimedia Commons) | its six colours |
| Dropbox, iCloud, Box (D1212, backup places) | Simple Icons 13.21.0 (CC0) | Dropbox blue `#0061FF`, iCloud blue `#3693F3`, Box blue `#0061D5` |
| GitHub | Simple Icons | ink |
| Obsidian (D341, To-do sources) | Simple Icons 13.21.0 (CC0) | Obsidian purple `#7C3AED` (obsidian.md) |
| Jira (D341, coming soon on To-do sources) | Simple Icons 13.21.0 (CC0) | Atlassian blue `#0052CC` (atlassian.design/foundations/logos) |
| Discord | Simple Icons | Blurple `#5865F2` |
| OOMOL | oomol.com/img/brand/oomol-mark.svg | ink |
| Tuwa | tuwa.ai/favicon.svg (the t and its green dot; the clip at x = 84 cut into the path) | `#30D158`, the t in ink |
| Cursor, Cline, Windsurf | LobeHub icons 1.75.0 | ink |
| Gemini | LobeHub icons 1.75.0 (`gemini-color`) | its own gradients |
| Zed, Raycast | Simple Icons | `#084CCF`, `#FF6363` |
| Nowledge Mem (D916) | its app icon from the official media kit, <https://mem.nowledge.co/brand/nowledge-mem-media-kit.zip> (`app-icon/nowledge-mem-app-icon-1024.png`, the same file as <https://mem.nowledge.co/brand/nowledge-mem-app-icon-1024.png>), downloaded 2026-12-08 from <https://mem.nowledge.co/brand>; cropped to the tile (the kit's transparent macOS margin removed), 128 px PNG for the Mac, 120 px WebP for the web and `design/context-loop.html`, 64/128 AVIF and WebP for the site | as supplied |

Nowledge Mem's brand page (read 2026-12-08) asks for its files used as they are: no redrawing,
recolouring, outlining, rotating or stretching of the mark or the icon, and no rebuilt gradient tile;
the black one-colour mark on light, the white on dark; the lockup at least 16 px tall. Ducter shows Mem
as its app, so it uses only the app icon, unaltered apart from the crop; the one-colour mark
(`nowledge-mem-mark-{black,white}.svg`) and the lockup are not used. The page offers no animated
version. To refresh it, download the media kit again and re-run the crop at the three sizes above.

飞书 / Lark, DingTalk and WeCom are the traced marks: each product's own favicon (the product's
mark, not a redraw) became a few paths in the set's 24, in the mark's own colours; no official
vector path was published in the sets this repo uses (D686; research/252 traces DingTalk's 444 px
favicon and WeCom's 120 px share logo the same way, with no look-alike when the trace isn't
faithful — a letter tile remains the fallback).

The SVGs live in `apps/web/src/brand/` (the one source; each file names where its paths came
from) and are copied byte for byte to `apps/desktop/internal/theme/art/brand/`
(`brand_test.go` fails when they differ). Guidelines read: Slack's media kit asks for the mark
unaltered in its colours; Telegram, WeChat, Discord and GitHub publish marks for linking to their
products; Apple restricts its app icons to approved uses, so Messages is shown by the Simple Icons
rendering of the bubble, not Apple's icon file. The same rule as the coins applies: if an owner
objects, its tile goes back to the drawn stand-in (Accounts) or the letter, a one-line change in
`brandOf` / `toolBrand` on each client.
