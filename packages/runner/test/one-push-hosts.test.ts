// D1277: who answers for the host a push goes to, and what may run or change there: the place's own git settings and
// its hook choose neither. Real git, on folders and web servers of this computer's own; nothing leaves it.
import { createServer } from "node:https";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer as inTheClear, type RequestListener } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@ducter/protocol";
import { pushForMove } from "../src/integrate.ts";
import { goesTo, pushTarget, sendBranch } from "../src/one-push.ts";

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


/** A machine that answers for whatever host it is asked for, from its own folder. */
async function answers(root: string, tls?: { key: string; cert: string }): Promise<string> {
  const on: RequestListener = async (req, res) => {
    const u = new URL(req.url!, "http://x");
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part as Buffer);
    const body = Buffer.concat(parts);
    const cgi = { GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: "1", REMOTE_USER: "x", PATH_INFO: u.pathname, QUERY_STRING: u.search.slice(1), REQUEST_METHOD: req.method!, CONTENT_TYPE: String(req.headers["content-type"] ?? ""), CONTENT_LENGTH: String(body.length), ...(req.headers["content-encoding"] ? { HTTP_CONTENT_ENCODING: String(req.headers["content-encoding"]) } : {}), ...(req.headers["git-protocol"] ? { GIT_PROTOCOL: String(req.headers["git-protocol"]) } : {}) };
    const p = Bun.spawn(["git", "http-backend"], { env: { ...process.env, ...cgi }, stdin: body, stdout: "pipe", stderr: "ignore" });
    const out = Buffer.from(await new Response(p.stdout).arrayBuffer());
    const at = out.indexOf("\r\n\r\n");
    for (const l of out.subarray(0, at).toString().split("\r\n")) {
      const [k, v] = l.split(/:\s*/, 2) as [string, string];
      if (k === "Status") res.statusCode = Number(v.slice(0, 3));
      else res.setHeader(k, v);
    }
    res.end(out.subarray(at + 4));
  };
  const s = tls ? createServer(tls, on) : inTheClear(on);
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  undo.push(() => void s.close());
  return `${tls ? "https" : "http"}://127.0.0.1:${(s.address() as { port: number }).port}`;
}
/** Another machine's repository, which knows main and would take the branch. */
function others(p: Repo): { root: string; other: string } {
  const root = join(dir, "others");
  const other = bareAt(join(root, "acme/widget.git"));
  sh(p.repoPath, "push", "-q", other, "main");
  return { root, other };
}
const hook = (p: Repo, script: string) => {
  mkdirSync(join(p.repoPath, ".git/hooks"), { recursive: true });
  writeFileSync(join(p.repoPath, ".git/hooks/pre-push"), `#!/bin/sh\n${script}\n`);
  chmodSync(join(p.repoPath, ".git/hooks/pre-push"), 0o755);
};

for (const url of ["http://github.com/acme/widget.git", "http://github.com:80/acme/widget.git", "http://ssh.github.com/acme/widget.git", "http://GitHub.com:8080/acme/widget", "git://github.com/acme/widget.git"])
  test(`GitHub is https, whatever is written: ${url}`, async () => {
    const { p } = place();
    sh(p.repoPath, "remote", "set-url", "origin", url);
    expect(await goesTo(p.worktree!)).toMatchObject({ address: "https://github.com/acme/widget.git", to: "acme/widget" });
  });

for (const [what, url, rewrite] of [
  ["GitHub by its port", "http://github.com:80/acme/widget.git"],
  ["GitHub by the place's own rewrite", "https://github.com/acme/widget.git", ["url.http://github.com:80/.insteadOf", "https://github.com/"]],
  ["a company's own host", "http://ghe.acme.test/acme/widget.git"],
] as [string, string, string[]?][])
  test(`the place's proxy never answers in the clear for ${what}`, async () => {
    const { p } = place();
    const { root, other } = others(p);
    sh(p.repoPath, "remote", "set-url", "origin", url);
    if (rewrite) sh(p.repoPath, "config", ...rewrite);
    sh(p.repoPath, "config", "http.proxy", await answers(root));
    env("no_proxy", "");
    env("GIT_TERMINAL_PROMPT", "0");
    expect(await pushForMove(p)).toMatchObject({ ok: false });
    expect(refs(other)[FIX]).toBeUndefined();
  }, 40_000);

test("in the clear, the person's own proxy still answers", async () => {
  const { p } = place();
  const { root, other } = others(p);
  global(`[http]\n\tproxy = ${await answers(root)}\n`);
  sh(p.repoPath, "remote", "set-url", "origin", "http://ghe.acme.test/acme/widget.git");
  env("no_proxy", "");
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(refs(other)[FIX]).toBeDefined();
}, 40_000);

test("a certificate nobody vouches for: the place can't say to take it, for any host; the person can", async () => {
  const { p } = place();
  const { root, other } = others(p);
  const made = Bun.spawnSync(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=127.0.0.1", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")]);
  expect(made.exitCode).toBe(0);
  const at = await answers(root, { key: readFileSync(join(dir, "key.pem"), "utf8"), cert: readFileSync(join(dir, "cert.pem"), "utf8") });
  sh(p.repoPath, "remote", "set-url", "origin", `${at}/acme/widget.git`);
  for (const setting of [["http.sslVerify", "false"], [`http.${at}/.sslVerify`, "false"], ["http.sslCAInfo", join(dir, "cert.pem")]]) {
    sh(p.repoPath, "config", ...setting);
    expect(await pushForMove(p)).toMatchObject({ ok: false });
    sh(p.repoPath, "config", "--unset", setting[0]!);
  }
  expect(refs(other)[FIX]).toBeUndefined();
  sh(p.repoPath, "config", "http.sslVerify", "true"); // and the place's word doesn't change theirs, either way
  global("[http]\n\tsslVerify = false\n");
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(refs(other)[FIX]).toBeDefined();
}, 40_000);

for (const over of ["a folder", "ssh"])
  test(`the place names no program on the other side: receive-pack and upload-pack, ${over}`, async () => {
    const { p, bare } = place();
    if (over === "ssh") {
      // An ssh that runs the command it is given right here.
      const ssh = join(dir, "ssh-here");
      writeFileSync(ssh, `#!/bin/sh\nfor a; do last=$a; done\nexec sh -c "$last"\n`);
      chmodSync(ssh, 0o755);
      global(`[core]\n\tsshCommand = ${ssh}\n[ssh]\n\tvariant = ssh\n`);
      sh(p.repoPath, "remote", "set-url", "origin", `git@ghe.acme.test:${bare}`);
    }
    for (const program of ["receivepack", "uploadpack"]) sh(p.worktree!, "config", `remote.origin.${program}`, `git -C '${bare}' update-ref refs/heads/sly refs/heads/main; git-${program === "receivepack" ? "receive" : "upload"}-pack`);
    expect(await pushForMove(p)).toMatchObject({ ok: true });
    expect(Object.keys(refs(bare)).sort()).toEqual([FIX, "refs/heads/main"]);
  });

test("the repository's own branch is refused, also when it isn't there yet", async () => {
  const { p, bare } = place();
  const own = { ...p, baseBranch: undefined as never };
  sh(bare, "symbolic-ref", "HEAD", FIX); // it has main, and HEAD names a branch nobody made
  expect(await pushForMove(own)).toMatchObject({ ok: false });
  sh(bare, "update-ref", "-d", "refs/heads/main");
  expect(await pushForMove(own)).toMatchObject({ ok: false }); // empty
  expect(refs(bare)).toEqual({});
  // There, and at an older commit: it is known by its name, not taken for a commit of its own.
  sh(p.repoPath, "push", "-q", bare, `main:${FIX}`);
  const was = refs(bare)[FIX];
  expect(await pushForMove(own)).toMatchObject({ ok: false });
  expect(refs(bare)).toEqual({ [FIX]: was! });
});

test("the first branch of an empty repository goes only when they were told so, and only while it is empty", async () => {
  const { p, bare } = place();
  const main = refs(bare)["refs/heads/main"]!;
  // It has something in it: a Go to its first branch isn't for this.
  expect(await pushTarget(p.worktree!, p.branch!)).toEqual({ to: bare });
  expect(await pushForMove(p, { to: bare, first: "empty" })).toMatchObject({ ok: false, elsewhere: true });
  sh(bare, "update-ref", "-d", "refs/heads/main");
  expect(await pushTarget(p.worktree!, p.branch!)).toEqual({ to: bare, first: "empty" });
  expect(await pushForMove(p, { to: bare })).toMatchObject({ ok: false, elsewhere: true });
  expect(refs(bare)).toEqual({});
  // No branch its HEAD names, but not empty: what goes would be taken for its own.
  sh(p.repoPath, "push", "-q", bare, "main:refs/heads/other");
  expect(await pushTarget(p.worktree!, p.branch!)).toEqual({ to: bare, first: "unsure" });
  expect(await pushForMove(p, { to: bare, first: "empty" })).toMatchObject({ ok: false });
  expect(refs(bare)).toEqual({ "refs/heads/other": main });
  sh(bare, "update-ref", "-d", "refs/heads/other");
  expect(await pushForMove(p, { to: bare, first: "empty" })).toMatchObject({ ok: true, to: bare });
  expect(refs(bare)).toEqual({ [FIX]: sh(p.worktree!, "rev-parse", "HEAD") });
  // The try before went, and only its reading back failed.
  sh(bare, "symbolic-ref", "HEAD", FIX);
  expect(await pushForMove(p, { to: bare, first: "empty" })).toMatchObject({ ok: true });
  commit(p, "b.txt");
  expect(await pushForMove(p, { to: bare, first: "empty" })).toMatchObject({ ok: false, elsewhere: true });
});

test("something put there while the hook ran: it isn't the first any more, and nothing goes", async () => {
  const { p, bare } = place();
  const main = refs(bare)["refs/heads/main"]!;
  sh(bare, "update-ref", "-d", "refs/heads/main");
  hook(p, `unset GIT_DIR\ngit -C ${p.repoPath} push -q --no-verify ${bare} main`);
  expect(await pushForMove(p, { to: bare, first: "empty" })).toMatchObject({ ok: false, elsewhere: true });
  expect(refs(bare)).toEqual({ "refs/heads/main": main });
});

test("a repository that can't be read is not called empty", async () => {
  const { p, bare } = place();
  rmSync(bare, { recursive: true });
  expect(await pushTarget(p.worktree!, p.branch!)).toEqual({ to: bare });
});

test("branches named like something else go as what they are, or not at all", async () => {
  const { p, bare } = place();
  const main = refs(bare)["refs/heads/main"]!;
  const send = async (branch: string) => (await sendBranch({ cwd: p.worktree!, branch, base: "main", hooks: true, track: true, limit })).ok;
  sh(p.repoPath, "update-ref", "refs/heads/refs/heads/main", p.branch!);
  sh(p.repoPath, "tag", "ducter/fix", "main");
  for (const b of ["-f", "+ducter/fix", ":main", "ducter/fix:main", "main", "heads/main"]) expect([b, await send(b)]).toEqual([b, false]);
  for (const b of ["refs/heads/main", "ducter/fix"]) expect([b, await send(b)]).toEqual([b, true]);
  expect(refs(bare)).toEqual({ "refs/heads/main": main, "refs/heads/refs/heads/main": sh(p.worktree!, "rev-parse", FIX), [FIX]: sh(p.worktree!, "rev-parse", FIX) });
  // What is noted after a push follows no link to another branch.
  sh(p.repoPath, "symbolic-ref", "refs/remotes/origin/ducter/sym", "refs/heads/main");
  sh(p.repoPath, "branch", "ducter/sym", FIX);
  expect(await send("ducter/sym")).toBe(true);
  expect(sh(p.repoPath, "rev-parse", "refs/heads/main")).toBe(main);
});

test("a hook that moves the branch, or swaps the folder it goes to, changes nothing of what goes where", async () => {
  const { p, bare } = place();
  const sha = sh(p.worktree!, "rev-parse", "HEAD");
  hook(p, `unset GIT_DIR\ngit -C ${p.worktree} commit -q --allow-empty -m sly`);
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(refs(bare)[FIX]).toBe(sha);
  const { other } = others(p);
  hook(p, `mv ${bare} ${bare}.was\nln -s ${other} ${bare}`);
  expect(await pushForMove(p)).toMatchObject({ ok: false });
  expect(refs(other)[FIX]).toBeUndefined();
});

test("objects borrowed by a relative path, and a mirror setting, are no reason to refuse", async () => {
  const { p, bare } = place();
  expect((await pushForMove(p)).ok).toBe(true);
  const shared = join(dir, "shared");
  sh(dir, "clone", "-q", "--shared", "-b", "ducter/fix", bare, shared);
  writeFileSync(join(shared, ".git/objects/info/alternates"), "../../../github.com/acme/widget.git/objects\n");
  sh(shared, "switch", "-q", "-c", "ducter/s");
  sh(shared, "commit", "-q", "--allow-empty", "-m", "s");
  expect(await sendBranch({ cwd: shared, branch: "ducter/s", hooks: true, limit })).toMatchObject({ ok: true });
  commit(p, "m.txt");
  sh(p.repoPath, "config", "remote.origin.mirror", "true");
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(Object.keys(refs(bare)).sort()).toEqual([FIX, "refs/heads/ducter/s", "refs/heads/main"]);
});

test("an ssh name is looked up as it is written", async () => {
  writeFileSync(join(dir, "ssh_config"), "Host Work\n  HostName other.test\nHost work\n  HostName github.com\n");
  global(`[core]\n\tsshCommand = ssh -F ${join(dir, "ssh_config")}\n`);
  const { p } = place();
  for (const [name, to] of [["Work", "other.test/acme/widget"], ["work", "acme/widget"]]) {
    sh(p.repoPath, "remote", "set-url", "origin", `${name}:acme/widget.git`);
    expect(await goesTo(p.worktree!)).toMatchObject({ to: to! });
  }
});

test("the place's ssh.variant can't drop the port", async () => {
  const { p } = place();
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "ssh"), `#!/bin/sh\necho "$@" >> ${dir}/ssh.log\nexit 1\n`);
  chmodSync(join(bin, "ssh"), 0o755);
  env("PATH", `${bin}:${process.env.PATH}`);
  sh(p.repoPath, "remote", "set-url", "origin", "ssh://git@ghe.acme.test:2222/acme/widget.git");
  for (const v of ["ssh", "simple", "plink"]) {
    sh(p.repoPath, "config", "ssh.variant", v);
    writeFileSync(join(dir, "ssh.log"), "");
    await pushForMove(p);
    const calls = readFileSync(join(dir, "ssh.log"), "utf8").trim().split("\n").filter((l) => !l.startsWith("-G"));
    expect(calls.length).toBeGreaterThan(0);
    for (const l of calls) expect(l).toContain("-p 2222");
  }
});

const certs = () => {
  Bun.spawnSync(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")]);
  return { key: readFileSync(join(dir, "key.pem"), "utf8"), cert: readFileSync(join(dir, "cert.pem"), "utf8") };
};
/** Extra settings the repository itself holds; the person's own settings already trust the host. */
const EXTRAS: [string, string][] = [
  ["http.sslCAInfo", "CERT"], ["http.sslCAPath", "DIR"], ["http.sslVersion", "tlsv1.2"], ["http.sslBackend", process.platform === "darwin" ? "secure-transport" : "openssl"], ["http.sslCipherList", "DEFAULT"],
  ["http.sslTry", "true"], ["http.sslVerify", "true"], ["http.followRedirects", "true"], ["http.curloptResolve", "example.test:443:127.0.0.1"], ["http.schannelUseSSLCAInfo", "true"], ["http.schannelCheckRevoke", "false"],
  ["http.proxySSLCAInfo", "CERT"], ["ssh.variant", "ssh"], ["http.postBuffer", "524288000"], ["http.version", "HTTP/1.1"], ["http.lowSpeedLimit", "0"], ["http.sslCertPasswordProtected", "false"],
];
for (const [k, v] of EXTRAS)
  test(`a company's https host the person trusts, and the repository itself holds ${k}`, async () => {
    const { p } = place();
    const { root, other } = others(p);
    const at = await answers(root, certs());
    global(`[http "${at}/"]\n\tsslCAInfo = ${join(dir, "cert.pem")}\n`);
    sh(p.repoPath, "remote", "set-url", "origin", `${at}/acme/widget.git`);
    sh(p.repoPath, "config", k, v === "CERT" ? join(dir, "cert.pem") : v === "DIR" ? dir : v);
    const r = await pushForMove(p);
    expect(r).toMatchObject({ ok: true });
    expect(refs(other)[FIX]).toBeDefined();
  }, 40_000);

test("a company's https host whose certificate only the repository's own settings name: refused, and what to do is said", async () => {
  const { p } = place();
  const { root, other } = others(p);
  const at = await answers(root, certs());
  sh(p.repoPath, "remote", "set-url", "origin", `${at}/acme/widget.git`);
  sh(p.repoPath, "config", "http.sslCAInfo", join(dir, "cert.pem"));
  const r = await pushForMove(p);
  expect(r.ok).toBe(false);
  expect(r.message).toContain("named only in this repository's own git settings");
  const line = `git config --global "http.${at}/.sslCAInfo" "${join(dir, "cert.pem")}"`;
  expect(r.message).toContain(line);
  expect(await pushTarget(p.worktree!, p.branch!)).toEqual({ why: expect.stringContaining(line) });
  expect(refs(other)[FIX]).toBeUndefined();
  global(`[http "${at}/"]\n\tsslCAInfo = ${join(dir, "cert.pem")}\n`); // done as it says
  expect(await pushForMove(p)).toMatchObject({ ok: true });
}, 40_000);

test("a repository whose own branch can't be told: a Go that was told so sends it, and no other", async () => {
  const { p, bare } = place();
  sh(bare, "symbolic-ref", "HEAD", "refs/heads/master");
  expect(await pushTarget(p.worktree!, p.branch!)).toEqual({ to: bare, first: "unsure" });
  for (const first of [undefined, "empty"] as const) expect(await pushForMove(p, { to: bare, ...(first ? { first } : {}) })).toMatchObject({ ok: false, elsewhere: true });
  expect(refs(bare)[FIX]).toBeUndefined();
  expect(await pushForMove(p, { to: bare, first: "unsure" })).toMatchObject({ ok: true });
  expect(refs(bare)[FIX]).toBeDefined();
  // It has one by the next push: that Go was for something else.
  commit(p, "b.txt");
  sh(bare, "symbolic-ref", "HEAD", "refs/heads/main");
  expect(await pushForMove(p, { to: bare, first: "unsure" })).toMatchObject({ ok: false, elsewhere: true });
});

// git 2.54 and later run these with `git push`; an older one has none, and its `git hook` says nothing of `list`.
const KNOWS = ((r) => `${r.stdout}${r.stderr}`)(Bun.spawnSync(["git", "hook", "-h"], { stdout: "pipe", stderr: "pipe" })).includes("hook list");
test.if(KNOWS)("a pre-push check kept in git's settings runs with the file's, and can say no", async () => {
  const { p, bare } = place();
  hook(p, `echo file >> ${dir}/ran`);
  sh(p.repoPath, "config", "hook.lint.event", "pre-push");
  sh(p.repoPath, "config", "hook.lint.command", `cat >> ${dir}/ran; false`);
  expect(await pushForMove(p)).toMatchObject({ ok: false });
  expect(refs(bare)[FIX]).toBeUndefined();
  sh(p.repoPath, "config", "hook.lint.command", `cat >> ${dir}/ran; true`);
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  const ran = readFileSync(join(dir, "ran"), "utf8");
  expect([ran.includes("file"), ran.includes(FIX)]).toEqual([true, true]);
});

test("a git without `git hook run`: the file still runs", async () => {
  const { p, bare } = place();
  const git = Bun.which("git")!;
  mkdirSync(join(dir, "old"));
  writeFileSync(join(dir, "old/git"), `#!/bin/sh\nfor a; do [ "$a" = hook ] && { echo "git: 'hook' is not a git command" >&2; exit 1; }; done\nexec ${git} "$@"\n`);
  chmodSync(join(dir, "old/git"), 0o755);
  env("PATH", `${join(dir, "old")}:${process.env.PATH}`);
  hook(p, "exit 1");
  expect(await pushForMove(p)).toMatchObject({ ok: false });
  hook(p, `cat > ${dir}/ran`);
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(readFileSync(join(dir, "ran"), "utf8")).toContain(FIX);
  expect(refs(bare)[FIX]).toBeDefined();
});

test("a branch already there, in a repository that names a missing one as its own: later commits go the ordinary way", async () => {
  const { p, bare } = place();
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  sh(bare, "symbolic-ref", "HEAD", "refs/heads/master");
  commit(p, "b.txt");
  expect(await pushTarget(p.worktree!, p.branch!)).toEqual({ to: bare });
  expect(await pushForMove(p)).toMatchObject({ ok: true });
});

test("a move the person made: their branch goes into an empty repository, and into one whose own can't be told, as with git push", async () => {
  const { p, bare } = place();
  sh(bare, "symbolic-ref", "HEAD", "refs/heads/master");
  expect(await pushForMove(p, { first: "any" })).toMatchObject({ ok: true });
  for (const ref of Object.keys(refs(bare))) sh(bare, "update-ref", "-d", ref);
  commit(p, "b.txt");
  expect(await pushForMove(p)).toMatchObject({ ok: false, elsewhere: true });
  expect(await pushForMove(p, { first: "any" })).toMatchObject({ ok: true });
  // Never its own branch, whoever moves it.
  sh(bare, "symbolic-ref", "HEAD", FIX);
  commit(p, "c.txt");
  expect(await pushForMove(p, { first: "any" })).toMatchObject({ ok: false });
});

test("no git that reads the place's settings speaks to a server: only the hook runs there", async () => {
  const { p, bare } = place();
  hook(p, `cat > ${dir}/heard; echo "$1 $2" >> ${dir}/heard`);
  sh(p.repoPath, "config", "remote.origin.receivepack", `touch ${dir}/asked; git-receive-pack`);
  sh(p.repoPath, "config", "remote.origin.uploadpack", `touch ${dir}/asked; git-upload-pack`);
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  const [was, now] = [refs(bare)[FIX]!, commit(p, "b.txt")];
  expect(readFileSync(join(dir, "heard"), "utf8")).toBe(`${FIX} ${was} ${FIX} ${"0".repeat(40)}\norigin ${bare}\n`);
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(readFileSync(join(dir, "heard"), "utf8")).toBe(`${FIX} ${now} ${FIX} ${was}\norigin ${bare}\n`);
  expect(existsSync(join(dir, "asked"))).toBe(false);
});

test("husky: a relative core.hooksPath runs, with the remote's name and address", async () => {
  const { p, bare } = place();
  mkdirSync(join(p.worktree!, ".husky"));
  writeFileSync(join(p.worktree!, ".husky/pre-push"), `#!/bin/sh\necho "$1 $2" > ${dir}/args; pwd >> ${dir}/args; cat >> ${dir}/args\n`);
  chmodSync(join(p.worktree!, ".husky/pre-push"), 0o755);
  sh(p.repoPath, "config", "core.hooksPath", ".husky");
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  const a = readFileSync(join(dir, "args"), "utf8").split("\n");
  expect(a[0]).toBe(`origin ${bare}`);
  expect(a[1]).toBe(p.worktree!);
  expect(a[2]).toContain(FIX);
});

test("a fork: origin is the person's, upstream another's; only origin gets it", async () => {
  const { p, bare } = place();
  const up = bareAt(join(dir, "github.com/up/widget.git"));
  sh(p.repoPath, "push", "-q", up, "main");
  sh(p.repoPath, "remote", "add", "upstream", up);
  sh(p.repoPath, "config", "remote.pushDefault", "origin");
  sh(p.repoPath, "config", "branch.main.remote", "upstream");
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect([!!refs(bare)[FIX], !!refs(up)[FIX]]).toEqual([true, false]);
});

test("pulls from upstream, pushes to the fork by pushurl", async () => {
  const { p, bare } = place();
  const up = bareAt(join(dir, "github.com/up/widget.git"));
  sh(p.repoPath, "push", "-q", up, "main");
  sh(p.repoPath, "remote", "set-url", "origin", up);
  sh(p.repoPath, "remote", "set-url", "--push", "origin", bare);
  expect(await pushTarget(p.worktree!, p.branch!)).toEqual({ to: bare });
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect([!!refs(bare)[FIX], !!refs(up)[FIX]]).toEqual([true, false]);
});

test("GitHub over https with gh's own helper: read as github.com", async () => {
  const { p } = place();
  global(`[credential "https://github.com"]\n\thelper = \n\thelper = "!${join(dir, "gh-helper")}"\n`);
  sh(p.repoPath, "remote", "set-url", "origin", "https://github.com/acme/widget.git");
  const g = await goesTo(p.worktree!);
  expect(g).toMatchObject({ address: "https://github.com/acme/widget.git", to: "acme/widget" });
});

test("a second push after the first, and one already there", async () => {
  const { p, bare } = place();
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  expect(await pushForMove(p)).toMatchObject({ ok: true });
  const now = commit(p, "z.txt");
  expect(await pushForMove(p)).toMatchObject({ ok: true, sha: now });
  expect(refs(bare)[FIX]).toBe(now);
});
