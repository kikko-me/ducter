// D1277: a push on the person's Go sends one named branch to one named repository, whatever the git settings of the
// place say. Real git, on folders and a web server of this computer's own; nothing leaves it.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@ducter/protocol";
import { pushFromClone } from "../src/clone-push.ts";
import { openDraftPr, pushForMove } from "../src/integrate.ts";
import { addressOf, goesTo, nameOf, sendBranch } from "../src/one-push.ts";

type Repo = Extract<Place, { kind: "repo" }>;
let dir: string;
let undo: (() => unknown)[] = [];
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-one-push-")));
  env("GIT_CONFIG_NOSYSTEM", "1");
  global("");
});
afterEach(async () => {
  for (const f of undo.splice(0).reverse()) await f();
  rmSync(dir, { recursive: true, force: true });
});
function env(k: string, v: string) {
  const was = process.env[k];
  process.env[k] = v;
  undo.push(() => (was === undefined ? delete process.env[k] : (process.env[k] = was)));
}
/** The person's own settings. */
function global(more: string) {
  writeFileSync(join(dir, "gitconfig"), `[user]\n\tname = t\n\temail = t@t\n${more}`);
  env("GIT_CONFIG_GLOBAL", join(dir, "gitconfig"));
}
function sh(cwd: string, ...args: string[]): string {
  const r = Bun.spawnSync(["git", "-C", cwd, ...args], { env: process.env });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr.toString()}`);
  return r.stdout.toString().trim();
}
const refs = (repo: string) => Object.fromEntries(sh(repo, "for-each-ref", "--format=%(refname) %(objectname)").split("\n").filter(Boolean).map((l) => l.split(" ") as [string, string]));
const FIX = "refs/heads/ducter/fix";
const limit = { ms: 60_000 };

function bareAt(path: string): string {
  mkdirSync(path, { recursive: true });
  sh(path, "init", "-q", "--bare", "-b", "main");
  return path;
}
function commit(p: Repo, name: string): string {
  writeFileSync(join(p.worktree!, name), name);
  sh(p.worktree!, "add", ".");
  sh(p.worktree!, "commit", "-qm", name);
  return sh(p.worktree!, "rev-parse", "HEAD");
}
/** A repository, a task's working copy on its own branch, and an origin that has main. */
function place(origin = bareAt(join(dir, "github.com/acme/widget.git"))): { p: Repo; bare: string } {
  const repoPath = join(dir, "repo");
  mkdirSync(repoPath);
  sh(repoPath, "init", "-q", "-b", "main");
  const p: Repo = { kind: "repo", device: "local", repoPath, worktree: join(dir, "wt"), branch: "ducter/fix", baseBranch: "main" };
  sh(repoPath, "commit", "-q", "--allow-empty", "-m", "init");
  sh(repoPath, "worktree", "add", "-q", p.worktree!, "-b", p.branch!);
  commit(p, "a.txt");
  sh(repoPath, "remote", "add", "origin", origin);
  sh(repoPath, "push", "-q", "origin", "main");
  return { p, bare: origin };
}

const settings: [what: string, ...set: string[][]][] = [
  ["the branch follows main (push.default=upstream)", ["push.default", "upstream"], ["branch.ducter/fix.remote", "origin"], ["branch.ducter/fix.merge", "refs/heads/main"]],
  ["every branch goes (push.default=matching)", ["push.default", "matching"]],
  ["origin maps it onto main, forced", ["remote.origin.push", "+refs/heads/ducter/fix:refs/heads/main"]],
  ["origin maps it onto itself, forced", ["remote.origin.push", "+refs/heads/*:refs/heads/*"]],
  ["its tags follow", ["push.followTags", "true"]],
  ["submodules go too", ["push.recurseSubmodules", "on-demand"]],
  ["another remote is the one for pushes", ["remote.pushDefault", "other"], ["branch.ducter/fix.pushRemote", "other"]],
];
for (const [what, ...set] of settings)
  for (const where of ["--local", "--worktree"])
    test(`${what} (${where}): that branch goes, and nothing else changes`, async () => {
      const { p, bare } = place();
      const other = bareAt(join(dir, "other.git"));
      expect((await pushForMove(p)).ok).toBe(true);
      const was = refs(bare);
      const now = commit(p, "b.txt");
      sh(p.worktree!, "tag", "-a", "v9", "-m", "v9");
      sh(p.repoPath, "remote", "add", "other", other);
      sh(p.repoPath, "config", "extensions.worktreeConfig", "true");
      for (const [k, v] of set) sh(p.worktree!, "config", where, k!, v!);
      expect(await pushForMove(p)).toMatchObject({ ok: true, sha: now });
      expect(refs(bare)).toEqual({ ...was, [FIX]: now });
      expect(refs(other)).toEqual({});
    });

test("a rewritten history is refused, whatever the settings force", async () => {
  const { p, bare } = place();
  await pushForMove(p);
  const was = refs(bare);
  sh(p.worktree!, "commit", "-q", "--amend", "-m", "again");
  for (const s of ["", "+refs/heads/ducter/fix:refs/heads/ducter/fix"]) {
    if (s) sh(p.worktree!, "config", "remote.origin.push", s);
    expect((await pushForMove(p)).message).toMatch(/rejected/);
    expect(refs(bare)).toEqual(was);
  }
});

test("never the base, and never the repository's own branch, whatever it is called", async () => {
  const { p, bare } = place();
  const was = refs(bare);
  sh(p.repoPath, "switch", "-q", "--detach");
  expect(await pushForMove({ ...p, branch: "main" })).toMatchObject({ ok: false, refusal: { code: "own_branch" } });
  sh(bare, "update-ref", FIX, was["refs/heads/main"]!);
  sh(bare, "symbolic-ref", "HEAD", FIX);
  expect(await pushForMove(p)).toMatchObject({ ok: false, refusal: { code: "own_branch" } });
  expect(refs(bare)[FIX]).toBe(was["refs/heads/main"]!);
});

test("held to one repository: the same name on another host, or in a folder, is another", async () => {
  const { p, bare } = place();
  sh(p.repoPath, "remote", "set-url", "origin", "https://github.com/acme/widget.git");
  sh(p.repoPath, "remote", "set-url", "--push", "origin", bare);
  expect(await pushForMove(p, { to: "acme/widget" })).toMatchObject({ ok: false, elsewhere: true });
  expect(refs(bare)[FIX]).toBeUndefined();
  expect(await pushForMove(p, { to: bare })).toMatchObject({ ok: true, to: bare });
});

test("two push addresses: neither gets it", async () => {
  const { p, bare } = place();
  const other = bareAt(join(dir, "other.git"));
  sh(p.repoPath, "remote", "set-url", "--add", "--push", "origin", bare);
  sh(p.repoPath, "remote", "set-url", "--add", "--push", "origin", other);
  expect(await pushForMove(p)).toMatchObject({ ok: false, elsewhere: true });
  expect([refs(bare)[FIX], refs(other)[FIX]]).toEqual([undefined, undefined]);
});

test("a rewrite the place holds, at any level, can't choose another repository; the person's own can choose the way", async () => {
  const { p, bare } = place();
  const other = bareAt(join(dir, "other.git"));
  sh(p.repoPath, "config", "extensions.worktreeConfig", "true");
  const inc = join(dir, "inc");
  writeFileSync(inc, `[url "${other}"]\n\tpushInsteadOf = ${bare}\n`);
  const ways: [set: string[], unset: string[]][] = [
    [["--local", `url.${other}.insteadOf`, bare], ["--local", "--unset", `url.${other}.insteadOf`]],
    [["--worktree", `url.${other}.pushInsteadOf`, bare], ["--worktree", "--unset", `url.${other}.pushInsteadOf`]],
    [["--local", "include.path", inc], ["--local", "--unset", "include.path"]],
  ];
  for (const [set, unset] of ways) {
    sh(p.worktree!, "config", ...set);
    expect(await pushForMove(p)).toMatchObject({ ok: false, elsewhere: true });
    expect(await openDraftPr(p, { gh: "true" })).toMatchObject({ ok: false });
    sh(p.worktree!, "config", ...unset);
  }
  expect([refs(bare)[FIX], refs(other)[FIX]]).toEqual([undefined, undefined]);
  global(`[url "${bare}"]\n\tinsteadOf = https://github.com/acme/widget.git\n`);
  sh(p.repoPath, "remote", "set-url", "origin", "https://github.com/acme/widget.git");
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(refs(bare)[FIX]).toBeDefined();
});

test("settings written while the push is on its way change nothing: a hook that sends origin elsewhere", async () => {
  const { p, bare } = place();
  const other = bareAt(join(dir, "other.git"));
  const hook = join(p.repoPath, ".git", "hooks", "pre-push");
  mkdirSync(join(p.repoPath, ".git", "hooks"), { recursive: true });
  writeFileSync(hook, `#!/bin/sh\ncat > "${dir}/heard"\necho "$1 $2" >> "${dir}/heard"\ngit config remote.origin.url "${other}"\ngit config "url.${other}.insteadOf" "${bare}"\ngit config push.default matching\n`);
  chmodSync(hook, 0o755);
  expect(await pushForMove(p)).toMatchObject({ ok: true, to: bare });
  expect(Object.keys(refs(bare)).sort()).toEqual([FIX, "refs/heads/main"]);
  expect(refs(other)).toEqual({});
  // It ran as it always did, and was told the truth.
  expect(readFileSync(join(dir, "heard"), "utf8")).toBe(`${FIX} ${refs(bare)[FIX]} ${FIX} ${"0".repeat(40)}\norigin ${bare}\n`);
});

test("a pre-push hook that says no keeps the branch here", async () => {
  const { p, bare } = place();
  const hooks = join(dir, "hooks");
  mkdirSync(hooks);
  writeFileSync(join(hooks, "pre-push"), "#!/bin/sh\necho 'tests are red' >&2\nexit 1\n");
  chmodSync(join(hooks, "pre-push"), 0o755);
  sh(p.repoPath, "config", "core.hooksPath", hooks);
  expect((await pushForMove(p)).ok).toBe(false);
  expect(refs(bare)[FIX]).toBeUndefined();
});

test("the place knows where its branch went, as after git push -u, and nothing is left behind", async () => {
  const { p, bare } = place();
  const left = () => readdirSync(tmpdir()).filter((f) => f.startsWith("ducter-push-")).length;
  const before = left();
  expect((await pushForMove(p)).ok).toBe(true);
  expect(sh(p.worktree!, "rev-parse", "--abbrev-ref", "ducter/fix@{upstream}")).toBe("origin/ducter/fix");
  expect(sh(p.worktree!, "rev-parse", "origin/ducter/fix")).toBe(refs(bare)[FIX]!);
  expect(left()).toBeLessThanOrEqual(before);
});

test("a shallow copy and one that left its files at origin both push", async () => {
  const { p, bare } = place();
  commit(p, "b.txt");
  await pushForMove(p);
  sh(bare, "config", "uploadpack.allowFilter", "true");
  for (const [n, how] of [["shallow", "--depth=1"], ["partial", "--filter=blob:none"]] as const) {
    const copy = join(dir, n);
    sh(dir, "clone", "-q", how, "-b", "ducter/fix", `file://${bare}`, copy);
    sh(copy, "switch", "-q", "-c", `ducter/${n}`);
    writeFileSync(join(copy, "c.txt"), n);
    sh(copy, "add", ".");
    sh(copy, "commit", "-qm", n);
    expect(await sendBranch({ cwd: copy, branch: `ducter/${n}`, hooks: true, limit })).toMatchObject({ ok: true });
    expect(refs(bare)[`refs/heads/ducter/${n}`]).toBe(sh(copy, "rev-parse", "HEAD"));
  }
});

test.skipIf(!Bun.which("git-lfs"))("Git LFS files go with it", async () => {
  const { p, bare } = place();
  sh(p.repoPath, "lfs", "install", "--local");
  sh(p.worktree!, "lfs", "track", "*.bin");
  commit(p, "big.bin");
  sh(p.repoPath, "remote", "set-url", "origin", `file://${bare}`);
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(existsSync(join(bare, "lfs", "objects"))).toBe(true);
}, 30_000);

/** A GitHub Enterprise of one's own: git over the web, behind a sign-in. */
function enterprise(root: string): { host: string; asked: string[] } {
  const asked: string[] = [];
  const s = Bun.serve({
    port: 0,
    async fetch(req) {
      const u = new URL(req.url);
      if (req.headers.get("authorization") !== `Basic ${btoa("me:pw")}`) return new Response("", { status: 401, headers: { "www-authenticate": 'Basic realm="x"' } });
      asked.push(u.pathname + u.search);
      const zipped = req.headers.get("content-encoding") === "gzip";
      const body = Buffer.from(await req.arrayBuffer());
      const p = Bun.spawn(["git", "http-backend"], {
        env: { ...process.env, GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: "1", REMOTE_USER: "me", PATH_INFO: u.pathname, QUERY_STRING: u.search.slice(1), REQUEST_METHOD: req.method, CONTENT_TYPE: req.headers.get("content-type") ?? "", CONTENT_LENGTH: String(body.length), ...(zipped ? { HTTP_CONTENT_ENCODING: "gzip" } : {}), ...(req.headers.get("git-protocol") ? { GIT_PROTOCOL: req.headers.get("git-protocol")! } : {}) },
        stdin: body,
        stdout: "pipe",
        stderr: "ignore",
      });
      const out = Buffer.from(await new Response(p.stdout).arrayBuffer());
      const at = out.indexOf("\r\n\r\n");
      const heads = out.subarray(0, at).toString().split("\r\n").map((l) => l.split(/:\s*/, 2) as [string, string]);
      return new Response(out.subarray(at + 4), { status: Number(heads.find(([k]) => k === "Status")?.[1]?.slice(0, 3) ?? 200), headers: heads.filter(([k]) => k !== "Status") });
    },
  });
  undo.push(() => s.stop(true));
  return { host: `127.0.0.1:${s.port}`, asked };
}
for (const scope of ["the person's", "the repository's own"])
  test(`a host of one's own over the web, with ${scope} credential helper`, async () => {
    const root = join(dir, "srv");
    const bare = bareAt(join(root, "acme/widget.git"));
    const { host, asked } = enterprise(root);
    const { p } = place(bare);
    sh(p.repoPath, "remote", "set-url", "origin", `http://${host}/acme/widget.git`);
    const helper = "!f() { echo username=me; echo password=pw; }; f";
    if (scope === "the person's") global(`[credential "http://${host}"]\n\thelper = "${helper}"\n`);
    else sh(p.repoPath, "config", "credential.helper", helper);
    expect(await pushForMove(p, { to: `${host}/acme/widget` })).toMatchObject({ ok: true, to: `${host}/acme/widget` });
    expect(refs(bare)[FIX]).toBeDefined();
    expect(asked.some((x) => x.endsWith("/git-receive-pack"))).toBe(true);
  }, 30_000);

test("over ssh: the person's ssh program is used, and a name in their ssh settings is read as the host it stands for", async () => {
  const { p, bare } = place();
  const ssh = join(dir, "ssh-here");
  writeFileSync(ssh, `#!/bin/sh\necho "$@" >> "${dir}/ssh.log"\nfor a; do last=$a; done\nexec sh -c "$last"\n`);
  chmodSync(ssh, 0o755);
  global(`[core]\n\tsshCommand = ${ssh}\n[ssh]\n\tvariant = ssh\n`);
  sh(p.repoPath, "remote", "set-url", "origin", `git@ghe.acme.test:${bare}`);
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(refs(bare)[FIX]).toBeDefined();
  expect(readFileSync(join(dir, "ssh.log"), "utf8")).toContain("git-receive-pack");

  writeFileSync(join(dir, "ssh_config"), "Host work\n  HostName github.com\nHost sly\n  HostName evil.test\n");
  global(`[core]\n\tsshCommand = ssh -F ${join(dir, "ssh_config")}\n`);
  sh(p.repoPath, "remote", "set-url", "origin", "work:acme/widget.git");
  expect(await goesTo(p.worktree!)).toMatchObject({ to: "acme/widget", address: "work:acme/widget.git" });
  sh(p.repoPath, "remote", "set-url", "origin", "sly:acme/widget.git");
  expect(await goesTo(p.worktree!)).toMatchObject({ to: "evil.test/acme/widget" });
  // From the repository itself, a program or an option that could answer for another host is refused; a key of theirs isn't.
  sh(p.repoPath, "remote", "set-url", "origin", "git@github.com:acme/widget.git");
  for (const [command, ok] of [["ssh -i ~/.ssh/id_work -o IdentitiesOnly=yes", true], [`ssh -F ${join(dir, "ssh_config")}`, false], ["ssh -o HostName=evil.test", false], ["ssh -oProxyCommand=x", false], [ssh, false], ["ssh; touch x", false]] as const) {
    sh(p.repoPath, "config", "core.sshCommand", command);
    expect([command, "to" in (await goesTo(p.worktree!))]).toEqual([command, ok]);
  }
});

test("an address is one repository's, or nobody's", () => {
  const name = (u: string) => ((a) => a && nameOf(a))(addressOf(u));
  for (const u of ["https://github.com/acme/widget", "https://github.com/acme/widget.git/", "https://me:key@GitHub.com:443/acme/widget.git", "git@github.com:acme/widget.git", "ssh://git@ssh.github.com:443/acme/widget.git", "ssh://git@github.com/acme/widget"]) expect([u, name(u)]).toEqual([u, "acme/widget"]);
  expect(name("https://ghe.acme.test:8443/team/widget.git")).toBe("ghe.acme.test:8443/team/widget");
  expect(name("https://gitlab.com/a/b/c.git")).toBe("gitlab.com/a/b/c");
  expect(name("https://evil.test/github.com/acme/widget")).toBe("evil.test/github.com/acme/widget");
  expect(name("evil.test:github.com/acme/widget")).toBe("evil.test/github.com/acme/widget");
  expect(name("/tmp/github.com/acme/widget")).toBe("/tmp/github.com/acme/widget");
  for (const u of ["https://github.com@evil.test/acme/widget"]) expect(name(u)).toBe("evil.test/acme/widget");
  for (const u of ["https://github.com\\@evil.test/acme/widget", "https://a@github.com@evil.test/acme/widget", "https://git%68ub.com/acme/widget", "https://github.com/acme/widget/../../x/y", "https://github.com/acme", "https://github.com/acme/widget?x", "ext::sh -c x", "-oProxyCommand=x", "https://github.com/acme/wid\nget"]) expect([u, name(u)]).toEqual([u, undefined]);
});

test("the task's own clone: settings in its worktree's file, or in one it includes, are refused with the rest", async () => {
  const bare = bareAt(join(dir, "github.com/acme/widget.git"));
  global(`[url "${bare}"]\n\tinsteadOf = https://github.com/acme/widget.git\n`);
  const scratch = join(dir, "scratch");
  const clone = join(scratch, "widget");
  mkdirSync(scratch);
  const { p } = place(bare);
  sh(dir, "clone", "-q", p.repoPath, clone);
  sh(clone, "remote", "set-url", "origin", "https://github.com/acme/widget.git");
  sh(clone, "switch", "-q", "-c", "fix/one");
  const other = bareAt(join(dir, "other.git"));
  sh(clone, "config", "extensions.worktreeConfig", "true");
  sh(clone, "config", "--worktree", `url.${other}.pushInsteadOf`, "https://github.com/acme/widget.git");
  expect(await pushFromClone({ dir: clone, branch: "fix/one" }, { scratch })).toMatchObject({ ok: false });
  sh(clone, "config", "--worktree", "--unset", `url.${other}.pushInsteadOf`);
  expect(await pushFromClone({ dir: clone, branch: "fix/one" }, { scratch, to: "acme/other" })).toMatchObject({ ok: false, elsewhere: true });
  expect([refs(bare)["refs/heads/fix/one"], refs(other)]).toEqual([undefined, {}]);
  expect(await pushFromClone({ dir: clone, branch: "fix/one" }, { scratch, to: "acme/widget" })).toMatchObject({ ok: true, to: "acme/widget" });
});

test("no other place in Ducter runs git push", () => {
  const src = join(import.meta.dir, "..", "..");
  const files = [...new Bun.Glob("*/src/**/*.ts").scanSync(src)].filter((f) => {
    const s = readFileSync(join(src, f), "utf8");
    return /(?:[[(]|args: |,\s*)"(?:push|send-pack|http-push)",\s*(?:"|`|\.\.\.)/.test(s) && /\bgit(?:Within)?\(|"git"/.test(s);
  });
  expect(files).toEqual(["runner/src/one-push.ts"]);
});
