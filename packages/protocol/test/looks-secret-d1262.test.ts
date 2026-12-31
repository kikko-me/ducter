// D1262: a key of no known format goes wherever the person's words are kept, condensed or sent on, and
// what only looks odd (files, commits, versions, addresses, ids) stays. Every key here is made on the spot.
import { expect, test } from "bun:test";
import { asksForKey } from "../src/looks-secret.ts";
import { redactWith } from "../src/redact.ts";

const strict = (s: string) => redactWith(s, () => "[gone]", { strict: true, looks: true });
let seed = 7;
const rnd = (n: number) => ((seed = (seed * 48271) % 2147483647), seed % n);
const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const of = (abc: string, n: number) => Array.from({ length: n }, () => abc[rnd(abc.length)]).join("");
const HEX = "0123456789abcdef";
const B36 = "abcdefghijklmnopqrstuvwxyz0123456789";

const SHAPES: Record<string, () => string> = {
  "hex.mixed": () => `${of(HEX, 32)}.${of(B62, 16)}`,
  "mixed.mixed": () => `${of(B62, 16)}.${of(B62, 32)}`,
  "hex.hex": () => `${of(HEX, 24)}.${of(HEX, 48)}`,
  "small.small": () => `${of(B36, 20)}.${of(B36, 32)}`,
  "one run of 32": () => of(B62, 32),
  "one run of 43 with - and _": () => of(`${B62}-_`, 43),
  "small letters and digits, 40": () => of(B36, 40),
};
for (const [name, make] of Object.entries(SHAPES))
  test(`a random key goes by its looks alone: ${name}`, () => {
    let kept = 0;
    for (let i = 0; i < 500; i++) {
      const k = make();
      if (strict(`先用这个 ${k} 试试，再告诉我`).includes(k)) kept++;
    }
    expect(kept).toBeLessThanOrEqual(15); // 3 in 100 at most, with nothing said beside it
  });

const LINES = [
  (k: string) => `密钥是 ${k}`,
  (k: string) => `新的密钥：${k}，别外传`,
  (k: string) => `my api key is ${k}, use it once`,
  (k: string) => `here is the token:\n${k}`,
  (k: string) => `${k} 是我的密钥`,
  (k: string) => `${k} is my secret key`,
  (k: string) => `Authorization: ${k}`,
  (k: string) => `curl -H "Authorization: Bearer ${k}" https://example.com`,
  (k: string) => `-H 'X-Service-Token: ${k}'`,
];
test("beside a word for a key, or in a header, a shorter one goes too, and the words around it stay", () => {
  const stayed = new Map<string, number>();
  let all = 0;
  for (const line of LINES)
    for (const make of [() => `${of(HEX, 8)}.${of(B62, 12)}`, () => `${of(HEX, 31)}7`, () => `${of(B62, 14)}5x`, ...Object.values(SHAPES)])
      for (let i = 0; i < 40; i++) {
        const out = strict(line(make()));
        all++;
        if (!out.includes("[gone]")) stayed.set(line("<key>"), (stayed.get(line("<key>")) ?? 0) + 1);
      }
  // By chance one in some hundreds reads like a name; no way of saying it lets them all through.
  expect(Math.max(0, ...stayed.values())).toBeLessThanOrEqual(6); // of 400 for each way
  expect(all).toBe(LINES.length * 400);
  expect(strict("密码是 tiger-77! 记一下")).toBe("密码是 [gone] 记一下");
  expect(strict("the password is Blue42sky")).toBe("the password is [gone]");
});

test("what is no key stays exactly as it was", () => {
  const plain = [
    "看下 packages/partner/src/start-size-d1262.test.ts 和 IMG_20261231_123456.jpg",
    "main 在 4f4f8d5a9b2c1e3d7f6a8b9c0d1e2f3a4b5c6d7e，短的是 952bdf83d",
    "the token bug was fixed in commit 4f4f8d5a9b2c1e3d7f6a8b9c0d1e2f3a4b5c6d7e",
    "image ghcr.io/wey-gu/ducter@sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "升到 0.1.360，之前是 v1.27.0-rc.1+build.20261231",
    "开 ducter-git-main-abc123xyz.vercel.app 或者 d111111abcdef8.cloudfront.net 看看",
    "https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#heading=h.gjdgxs",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
    "task t_0097, S0001, kp_1a2b3c4d5e, act_t_0097_merge, D1262, #1026, PR 1031",
    "0b7c2f1e-3f59-4d57-9a53-0d1c0a8f2b11 这个会话",
    "01JGFJJZ8Q4V6X2M9K7T5R3W1N 这条",
    "use claude-opus-5-6 or gpt-5.6-mini-2026-10-01 for the key steps of start-size-d1262",
    "dueToCondenseHeldWordsV2 和 ReplyTookTelemetryHandler2 都改掉",
    "WINDOW_DEFAULTS_FOR_CLAUDE_CODE_2026 stays, DUCTER_DATA_DIR=/home/w/.ducter",
    "token use of session agent-0b7c2f1e-3f59-4d57-9a53-0d1c0a8f2b11 on branch worktree-agent-a55f33cfcf026e6c1",
    "Authorization: Bearer <your token>, or Authorization: Bearer $TOKEN_FROM_ENV",
    "report-2026-12-31-1230-v2-final.pdf，和 会议纪要-20261231-第3版.docx",
    "the key file is packages/protocol/src/looks-secret.ts",
    "关键是 partner-start-size 这个分支，密码的事 2026-12-31 再说",
    "密码改了没？token 用了 120000 个，key 在 1Password 里",
    "the key point: quick-words-d1261 lands before 0.1.361",
    "wey-gu/ducter#1026 and nowledge-co/mem#13193, branch ducter/partner-start-size",
    "打到 +86 138 0000 0000，周三 14:30 之后",
    "internationalization_and_localization_support_2026",
    "npm i @modelcontextprotocol/server-everything@2026.7.4 && bun run eval:partner --model haiku",
    "/Users/me/Library/Application Support/Ducter/worktrees/quick-words/apps/desktop/internal/protocol/usage.go",
  ];
  for (const s of plain) expect(strict(s)).toBe(s);
});

test("ids, hashes, addresses, diff lines and build stamps stay, near a word for a key too", () => {
  const ids: (() => string)[] = [
    () => `toolu_01${of(B62, 22)}`,
    () => `msg_01${of(B62, 22)}`,
    () => `chatcmpl-${of(B62, 29)}`,
    () => of(HEX, 40),
    () => of(HEX, 64),
    () => `0x${of(HEX, 40)}`,
    () => `0x${of(HEX, 64)}`,
    () => `https://github.com/a/b/pull/12/files#diff-${of(HEX, 64)}R${rnd(400)}`,
    () => `diff-${of(HEX, 64)}R7-R19`,
    () => `20261231T0412Z-${of(HEX, 9)}`,
    () => `0.1.360-canary.20261231+${of(HEX, 9)}`,
    () => `sha512-${of(B62, 86)}==`,
    () => `ghcr.io/a/b@sha256:${of(HEX, 64)}`,
    () => `00-${of(HEX, 32)}-${of(HEX, 16)}-01`,
  ];
  for (const make of ids)
    for (let i = 0; i < 40; i++)
      for (const s of [`看下 ${make()} 这个`, `the token bug, see ${make()}`]) expect(strict(s)).toBe(s);
  const h = of(HEX, 32);
  expect(strict(`密钥是 ${h}`)).toBe("密钥是 [gone]");
});

test("a sign-in link still opens; a token in an address goes", () => {
  const link = `https://auth.example.com/authorize?client_id=${of(B62, 32)}&state=${of(B62, 43)}&code_challenge=${of(B62, 43)}`;
  expect(strict(`打开登录：${link}`)).toBe(`打开登录：${link}`);
  const k = "qR7vK2mX9tB4nL6wZ3pH8sD5fG1jC0yT";
  for (const u of [`https://x.example.com/f?token=${k}`, `https://x.example.com/f?id=7&k=${k}`, `https://x.example.com/#t=${k}`]) expect(strict(u)).not.toContain(k);
});

test("a card that asks for a key itself is known by its question; one that asks for a yes about a key is not", () => {
  for (const q of ["把 API 密钥贴在这里，我来接上", "Paste the access token for the new account", "What's the password for the router?", "Do you have the key? Paste it here", "短信验证码是多少？"]) expect(asksForKey(q)).toBe(true);
  for (const q of ["哪天发布？", "要不要把密钥给小李？", "Should I give Ann the API key?", "这个密钥能不能删？", "Which model for the review?"]) expect(asksForKey(q)).toBe(false);
});

test("asking about one question changes nothing for the next text", () => {
  expect(asksForKey("Could you please find and then paste the new API key")).toBe(true);
  expect(strict(`key: ${of(HEX, 31)}7`)).toBe("key: [gone]");
});
