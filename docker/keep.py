#!/usr/bin/python3 -IS
"""Chooses which Ducter runs in its container, runs it, and starts it again when it dies (design/box.md "It updates
itself" and "When it keeps dying").

  keep.py <the image's program> [args]          the container's own start
  keep.py --once <the image's program> [args]   a line somebody runs in it: the same choice, then that program
  keep.py --pick <the image's program>          says the choice
  keep.py --can <the image's program>           says whether a program can run from the folder at all: yes or no

The newest runs: the image's own program, or a newer one in the person's folder that was put there over this image or
an older one (packages/core/src/box-program.ts puts it). A new one that doesn't come up, or dies a few times in its
first minutes, is marked and not chosen again; the one before it starts. One that has run well, as the image's own, is
never given up: when it dies like that, something else is wrong, and this holds the container up without Ducter until
it is over. A container that ends again and again can't be asked anything, and an updater beside
it passes over it for good. It says so in the log and on Ducter's port, stays unhealthy, lets a newer version in
(docker/ducter.sh looks for this process under the name HELD, so the port and whoever fills it have no part in that),
and tries Ducter again now and then. What a dead one leaves running ends with it, as with a container's end.

It runs as the folder's owner, never as root. Everything in the folder may have been written by a task: names are
matched, no link is followed, and the only file read is the one where a computer that does tasks keeps its home's
address, to ask whether that home answers.
"""
import ctypes, errno, http.client, http.server, json, os, re, signal, stat, sys, threading, time

TIMES, WITHIN = 3, 600  # so many deaths in so many seconds
WAITS = (300, 600, 1200, 1800)  # until it is tried again; the last one from then on
WELL = 600  # up for this long, it has run well
SOON = 60  # an end nobody asked for, with nothing wrong, this early is a death too
UP_BY = 300  # so long without being up and without working at it, a new version is taken for one that can't
WORKS = 30  # so many seconds of the processor in that time is work
MOVES = 8 << 20  # and so are so many bytes of the disk: a slow one's 30 small reads a second are four times that
SAYS = 300  # a start that is still at work says so this often
ASKS = 15  # how often the home of one that does tasks is asked whether it answers
AT_MOST = 7200  # and by then it is up, whatever it does
AGAIN = 75  # Ducter's own end when it has put a newer one in place (EXIT_UPDATE in packages/core/src/update.ts)
OLDER = 78  # it is older than what the folder's conversation was written by, and changed nothing (EXIT_OLDER in packages/core/src/log.ts)
REFUSED = 3  # a worker its home doesn't want any more (EXIT_REFUSED in packages/cli/src/worker.ts)
PASSING = (errno.EAGAIN, errno.ENOMEM, errno.EMFILE, errno.ENFILE, errno.ETXTBSY, errno.EINTR)  # says nothing about the program
LINE = "docker compose pull && docker compose up -d --force-recreate"
HELD = b"ducter-held"

opts = {"pace": "1", "data": os.environ.get("DUCTER_DATA_DIR") or "/data/.ducter", "mark": "/etc/ducter-image"}
while len(sys.argv) > 1 and sys.argv[1].startswith("--"):  # before the program only; all but once, pick and can are for tests
    k, _, v = sys.argv.pop(1)[2:].partition("=")
    opts[k] = v
pace = float(opts["pace"])  # every time above, that much shorter

VERSION = re.compile(r"(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})(?:-([0-9A-Za-z][0-9A-Za-z.-]{0,40}))?")


def order(version):
    """What sorts versions (packages/protocol/src/version.ts has the same order); None for anything else."""
    m = VERSION.fullmatch(version)
    if not m:
        return None
    pre = [(0, int(x), "") if re.fullmatch("[0-9]+", x) else (1, 0, x) for x in m[4].split(".")] if m[4] else []
    return (int(m[1]), int(m[2]), int(m[3]), not pre, pre)


def image():
    try:
        with open(opts["mark"]) as f:
            return f.readline().strip()
    except (OSError, ValueError):
        return ""


never = set()  # not again while this runs: a mark that couldn't be written, or a program that can't be started at all
sure = set()  # proven, and the mark couldn't be written yet


def which(path):
    """That very file: another one put in its place is another program."""
    try:
        f = os.stat(path, follow_symlinks=False)
        return path, f.st_ino, f.st_mtime_ns
    except OSError:
        return path


def found(base):
    """Every program of the folder that was put in over the image `base` or an older one: what sorts it, its path, its
    version, and its marks with their times."""
    fds, out = [], []

    def into(name, at=None, follow=False):
        fds.append(os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC | (0 if follow else os.O_NOFOLLOW), dir_fd=at))
        if os.fstat(fds[-1]).st_uid != os.geteuid():
            raise OSError(f"{name} is somebody else's")
        return fds[-1]

    def look(at, over, v):
        path = os.path.join(opts["data"], "program", over, v, "ducter")
        if order(v) is None:
            return
        d = into(v, at)
        f = os.stat("ducter", dir_fd=d, follow_symlinks=False)
        if stat.S_ISREG(f.st_mode) and f.st_uid == os.geteuid() and f.st_size and f.st_mode & 0o100 and (path, f.st_ino, f.st_mtime_ns) not in never:
            out.append((order(v), path, v, {n: os.stat(n, dir_fd=d, follow_symlinks=False).st_mtime_ns for n in {"ok", "bad", "no"} & set(os.listdir(d))}))

    try:
        # The folder itself may be a link: the person's own, to another disk. Nothing in it may.
        program = into("program", into(opts["data"], follow=True))
        for over in os.listdir(program):
            if order(over) is None or order(over) > order(base):
                continue
            try:
                at = into(over, program)
                for v in os.listdir(at):
                    try:
                        look(at, over, v)
                    except OSError:
                        pass
            except OSError:
                pass
    except OSError:
        pass
    finally:
        for fd in fds:
            os.close(fd)
    return out


def pick(own, above=None):
    """The program to run and its version: the image's, or the newest good one of the folder. What was put in over a
    newer image than this one is passed over: the person named an older image. above: the newest past that version,
    marked or not, or None."""
    base = image()
    best = (order(base), own, base) if above is None else (above, None, None)
    if order(base) is None or os.geteuid() == 0:
        return best[1:]
    for o, path, v, marks in found(base):
        if o > best[0] and (above is not None or not {"bad", "no"} & marks.keys()):
            best = (o, path, v)
    return best[1:]


def choose(own, floor):
    """pick(), once nothing up to the version `floor` can open the folder's conversation."""
    path, version = pick(own)
    if floor is not None and order(version) <= floor:
        newer = pick(own, floor)
        if newer[0]:
            return newer
    return path, version


def back(own, floor, version):
    """What to go back to from `version`, which doesn't run here: the good one a person left for it
    (`ducter update --to`), unless what is chosen has run well since; else what is chosen."""
    path, v = choose(own, floor)
    if path == own and os.geteuid() == 0 or order(version) is None:
        return path, v
    there = found(image())
    ran = max((m.get("ok", 0) for _, p, _, m in there if p == path), default=0)
    left = [(m["no"], o, p, x) for o, p, x, m in there if o > order(version) and m.keys() == {"ok", "no"} and m["no"] > ran]
    if left:
        _, _, path, v = max(left)
        forgive(path)
    return path, v


def can():
    """Whether a program in the folder would be taken and would run. Only a plain no is one: for want of room, say, the
    update itself says why."""
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, lambda *_: sys.exit(1))  # by way of `finally`
    d = os.path.join(opts["data"], f".try-{os.getpid()}")
    f = os.path.join(d, "ducter")
    try:
        os.mkdir(d, 0o700)
        with os.fdopen(os.open(f, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o700), "w") as out:
            out.write("#!/bin/sh\nexit 0\n")
        if os.geteuid() == 0 or any(os.stat(x).st_uid != os.geteuid() for x in (opts["data"], d, f)):
            return False
        try:
            return os.waitpid(os.posix_spawn(f, [f], {}), 0)[1] == 0
        except PermissionError:
            return False
    except OSError:
        return True
    finally:
        for sig in (signal.SIGTERM, signal.SIGHUP):
            signal.signal(sig, signal.SIG_IGN)
        tried(d)


def tried(d):
    for gone in (os.unlink, os.path.join(d, "ducter")), (os.rmdir, d):
        try:
            gone[0](gone[1])
        except OSError:
            pass


def tidy():
    """What a can() that was killed left in the folder."""
    try:
        for n in os.listdir(opts["data"]):
            d = os.path.join(opts["data"], n)
            if re.fullmatch(r"\.try-[0-9]+", n) and not os.path.islink(d):
                tried(d)
    except OSError:
        pass


def note(path, name, text="", quiet=False):
    """A mark beside a program of the folder."""
    try:
        fd = os.open(os.path.join(os.path.dirname(path), name), os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(text)
            f.flush()
            os.fsync(fd)
        return True
    except OSError as err:
        if not quiet:
            say(f"Couldn't write {name}: {err}", f"写不了 {name}：{err}")
        return False


def proven(path):
    return which(path) in sure or os.path.lexists(os.path.join(os.path.dirname(path), "ok"))


def forgive(path):
    for name in ("bad", "no"):
        try:
            os.unlink(os.path.join(os.path.dirname(path), name))
        except OSError:
            pass


def alive():
    """When a Ducter last said it is up (writeAlive in packages/core/src/update.ts)."""
    try:
        return os.stat(os.path.join(opts["data"], "updates", "alive.json"), follow_symlinks=False).st_mtime_ns
    except OSError:
        return None


def answers():
    """It serves, as Docker's own check asks it: saying so in a file takes room on the disk."""
    c = None
    try:
        c = http.client.HTTPConnection("127.0.0.1", int(os.environ.get("DUCTER_PORT", "7777")), timeout=2)
        c.request("GET", "/health")
        return c.getresponse().status == 200
    except (OSError, ValueError, OverflowError, http.client.HTTPException):
        return False
    finally:
        if c:
            c.close()


def theirs():
    """Whether the home that this one does tasks for answers, by any way it knows: its own
    /health, never a proxy's page or what stands in for it while it moves, and by its key's name where that is known. None: no home on file."""
    import urllib.request

    def get(url):
        # Some proxies turn away the name Python gives itself.
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": f"ducter/{image() or 0}"}), timeout=5) as r:
            return json.loads(r.read(1 << 16)) if r.status == 200 else {}

    try:
        with open(os.open(os.path.join(opts["data"], "worker.json"), os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)) as f:
            s = json.loads(f.read(1 << 20))
        bases = [s["url"], *(w.get("url") for w in s.get("ways") or [] if isinstance(w, dict))]
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
    for base in list(dict.fromkeys(b.rstrip("/") for b in bases if isinstance(b, str)))[:8]:
        try:
            if re.match("https?://", base):
                h = get(base + "/health")
                if h.get("ok") is True and not h.get("away") and (not s.get("fp") or get(f"{base}/.well-known/ducter-home?n={os.urandom(16).hex()}").get("fp") == s["fp"]):
                    return True
        except (OSError, ValueError, AttributeError, http.client.HTTPException):
            pass
    return False


def work(pid):
    """What it has done so far: seconds of the processor, bytes of the disk. 0 where nobody can say: some systems show
    only the one."""
    cpu = disk = 0
    try:
        with open(f"/proc/{pid}/stat") as f:
            t = f.read().rpartition(")")[2].split()
        cpu = (int(t[11]) + int(t[12])) / os.sysconf("SC_CLK_TCK")
    except (OSError, ValueError, IndexError):
        pass
    try:
        with open(f"/proc/{pid}/io") as f:
            io = dict(line.split(": ") for line in f.read().splitlines())
        disk = int(io["read_bytes"]) + int(io["write_bytes"])
    except (OSError, ValueError, KeyError):
        pass
    return cpu, disk


def starts(own):
    """What would be started: pick(), past any the system can't start at all."""
    while True:
        path, _ = pick(own)
        if path == own:
            return path
        try:
            null = [(os.POSIX_SPAWN_OPEN, n, os.devnull, os.O_RDWR, 0) for n in range(3)]
            pid = os.posix_spawn(path, [path, "--version"], {}, file_actions=null)
        except OSError as err:
            if err.errno in PASSING:
                return path
            never.add(which(path))
            continue
        send(pid, signal.SIGKILL)  # that it starts is all
        os.waitpid(pid, 0)
        return path


def once(own, args):
    path, _ = pick(own)
    for sig in (signal.SIGPIPE, signal.SIGXFSZ):
        signal.signal(sig, signal.SIG_DFL)  # Python ignores them, and a program would inherit that
    try:
        os.execv(path, [path, *args])
    except OSError:
        os.execv(own, [own, *args])


asked = threading.Event()  # to stop
child = 0  # Ducter's process


def pass_on(sig, _frame):
    if sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP, signal.SIGQUIT):
        asked.set()
    if child:
        send(child, sig)


def send(pid, sig):
    try:
        os.kill(pid, sig)
    except ProcessLookupError:
        pass


def run(program, new=None, home=True):
    """Ducter, until it ends: its exit code, and whether it was ended here because it never came up. new: the
    version of one that isn't proven yet.
    Whatever loses its own parent meanwhile ends up here and is seen off."""
    global child
    late = threading.Event()
    try:
        os.unlink(os.path.join(opts["data"], "updates", "alive.json"))  # the last one's word
    except OSError:
        pass
    was = alive()
    env = {**os.environ, "DUCTER_KEPT": str(os.getpid())}  # it may end with AGAIN: somebody starts it again
    child = pid = os.posix_spawn(program[0], program, env, setsigdef=[signal.SIGPIPE, signal.SIGXFSZ])
    if asked.is_set():  # it came while there was nobody to pass it on to
        send(child, signal.SIGTERM)

    def watch():
        began = moved = said = time.monotonic()
        up, done = began - WELL * pace if which(program[0]) in sure else None, work(pid)  # up: since when
        there, missed, asks = began if home else None, 0, 0  # there: since when the home of one that does tasks answers
        while child == pid and not asked.wait(pace):
            now = time.monotonic()
            if up is None and (alive() not in (was, None) or (home and answers())):
                up = now
            if up is not None:
                if now - up >= WELL * pace:
                    if note(program[0], "ok", quiet=which(program[0]) in sure):
                        return
                    sure.add(which(program[0]))  # a full disk, say: kept in mind, and tried again
                    up = now - (WELL - SAYS) * pace
                continue
            if not home and now >= asks:
                # It is up when its home has taken it in. Is it the new one's fault that it hasn't? Not while the home is
                # away: Update all restarts both, and a home may take long over its first start.
                h = theirs()
                now = time.monotonic()
                asks, missed = now + ASKS * pace, 0 if h else missed + 1
                if h or h is None:
                    there = there or (now if h else began)
                elif missed > 1:  # one lost answer isn't a home that went away
                    there = None
            w = work(pid)
            if w[1] - done[1] >= MOVES * pace or w[0] - done[0] >= WORKS * pace:
                moved, done = now, w  # bringing a big conversation forward can be one long step, which says nothing meanwhile
            if there is None:
                if now - said >= SAYS * pace:
                    said = now + 3600 * pace  # once in a while
                    say(f"Ducter {new} runs, and its home doesn't answer. Waiting for it.", f"Ducter {new} 在运行，给它派任务的那个 Ducter 没有回应，正在等它。")
                continue
            if now - max(moved, there) > UP_BY * pace or now - there > AT_MOST * pace:
                if alive() not in (was, None):
                    continue  # said while its home was being asked
                late.set()
                send(pid, signal.SIGTERM)
                asked.wait(10 * pace)
                if child == pid and not asked.is_set():
                    send(pid, signal.SIGKILL)
                return
            if now - said >= SAYS * pace:
                said, m = now, round((now - began) / pace / 60)
                say(f"Ducter {new} is still starting, and at work: {m} minutes so far.", f"Ducter {new} 还在启动，一直在忙：已经 {m} 分钟。")

    if new:
        threading.Thread(target=watch, daemon=True).start()
    while True:
        gone, status = os.wait()
        if gone == pid:
            child = 0
            return os.waitstatus_to_exitcode(status), late.is_set()


def left(stay=False):
    """What Ducter left behind, never anything else's: its own descendants, which come here once their parent is gone.
    stay: but for what keeps its sessions (`ducter hold`), which a newer one goes on with, as on any computer."""
    me = str(os.getpid())
    for d in os.listdir("/proc") if os.path.isdir("/proc") else ():
        if d.isdigit():
            try:
                with open(f"/proc/{d}/stat") as f:
                    if f.read().rpartition(")")[2].split()[1] != me:
                        continue
                with open(f"/proc/{d}/cmdline", "rb") as f:
                    if stay and f.read().split(b"\0")[1:2] == [b"hold"]:
                        continue
                yield int(d)
            except (OSError, IndexError):
                pass


def sweep(stay=False):
    until = time.monotonic() + 10
    while time.monotonic() < until:
        rest = list(left(stay))
        for pid in rest:
            send(pid, signal.SIGKILL)
        try:
            while os.waitpid(-1, os.WNOHANG)[0]:
                pass
        except ChildProcessError:
            return
        if not rest:
            return
        time.sleep(0.05)


def zh():
    return os.environ.get("DUCTER_LOCALE", "").startswith("zh")


def say(en, cn):
    print(cn if zh() else en, file=sys.stderr, flush=True)


PAGE = """<!doctype html><html lang="{lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light dark"><title>Ducter</title>
<style>body{{font:16px/1.6 system-ui,sans-serif;max-width:34rem;margin:12vh auto;padding:0 20px}}h1{{font-size:1.4rem;line-height:1.3}}
code{{font:14px/1.6 ui-monospace,monospace;overflow-wrap:break-word;user-select:all}}span{{white-space:nowrap}}</style>
<h1>{h}</h1><p>{a}</p><p>{b}</p><p><code>{line}</code></p><p>{c}</p><p><code>docker compose logs ducter</code></p></html>"""
WORDS = {
    "en": ("Ducter keeps stopping right after it starts",
           "Everything of yours is still in your folder. Ducter is tried again by itself now and then, and this page goes away once it runs.",
           "To put in the newest version, run this in the folder with your compose.yaml. Everything in that file restarts:",
           "Why it stops is in its log:"),
    "en-older": ("This Ducter is older than the one that ran here before",
                 "An older one can't open what a newer one has kept, so it changed nothing. Everything of yours is still in your folder.",
                 "To put in the newest version, run this in the folder with your compose.yaml. If that file names a version, write the newer one there first. Everything in the file restarts:",
                 "What it says is in its log:"),
    "zh-Hans-older": ("这个 Ducter 比之前在这里运行的旧",
                      "旧版本打不开新版本存下的东西，所以它什么都没动。你的东西都还在文件夹里。",
                      "要换上最新的版本，在放 compose.yaml 的文件夹里运行下面这行。文件里写着版本号的话，先改成新的。那个文件里的都会重启：",
                      "它说了什么，写在日志里："),
    "zh-Hans": ("Ducter 一启动就停，已经连着好几次",
                "你的东西都还在文件夹里。它会隔一阵自己再试，跑起来后这个页面就没了。",
                "要换上最新的版本，在放 compose.yaml 的文件夹里运行下面这行，那个文件里的都会重启：",
                "为什么停，写在它的日志里："),
}


class Page(http.server.BaseHTTPRequestHandler):
    timeout = 5
    older = False
    server_version, sys_version = "Ducter", ""

    def do_GET(self):
        cn = zh() if os.environ.get("DUCTER_LOCALE") else self.headers.get("accept-language", "").lower().startswith("zh")
        lang = "zh-Hans" if cn else "en"
        h, a, b, c = WORDS[lang + ("-older" if self.older else "")]
        body = PAGE.format(lang=lang, h=h, a=a, b=b, c=c, line=LINE.replace("&", "&amp;").replace("--force-recreate", "<span>--force-recreate</span>")).encode()
        self.send_response(503)  # 503 on /health too: Docker says unhealthy
        self.send_header("content-type", "text/html; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.send_header("cache-control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


class Port(http.server.ThreadingHTTPServer):
    daemon_threads = True
    room = threading.BoundedSemaphore(32)

    def process_request(self, request, client):
        if not self.room.acquire(blocking=False):
            return self.shutdown_request(request)
        super().process_request(request, client)

    def process_request_thread(self, request, client):
        try:
            super().process_request_thread(request, client)
        finally:
            self.room.release()

    def handle_error(self, *_):
        pass


def named(name):
    if sys.platform == "linux":
        ctypes.CDLL(None).prctl(15, name, 0, 0, 0)  # PR_SET_NAME: /proc/<this>/comm


def hold(seconds, chosen, older=False):
    """Until it is tried again, or another one is there."""
    named(HELD)
    Page.older, path = older, chosen()
    port = None
    try:
        port = Port((os.environ.get("DUCTER_HOST", "0.0.0.0"), int(os.environ.get("DUCTER_PORT", "7777"))), Page)
        threading.Thread(target=port.serve_forever, daemon=True).start()
    except (OSError, ValueError, OverflowError) as err:
        say(f"No page on Ducter's port: {err}", f"Ducter 的端口上放不了说明页：{err}")
    until = time.monotonic() + seconds
    while time.monotonic() < until and not asked.wait(min(2, seconds)) and chosen() == path:
        pass
    if port:
        port.shutdown()
        port.server_close()
    named(b"keep.py")


def main(own, args):
    if sys.platform == "linux":
        ctypes.CDLL(None).prctl(36, 1, 0, 0, 0)  # PR_SET_CHILD_SUBREAPER: left() finds them
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP, signal.SIGQUIT, signal.SIGUSR1, signal.SIGUSR2):
        signal.signal(sig, pass_on)
    tidy()
    home = args[:1] == ["up"]  # else it does tasks for another Ducter: nobody opens a page here, and Docker starts it again
    deaths, holds, last, floor, again = [], 0, None, None, False
    while not asked.is_set():
        path, version = choose(own, floor)
        put = path != own
        if path != last:
            deaths, holds, last, again = [], 0, path, False
        began, late = time.monotonic(), False
        try:
            code, late = run([path, *args], version if put and (which(path) in sure or not proven(path)) else None, home)
        except OSError as err:
            say(f"Ducter can't be started: {err}", f"Ducter 启动不了：{err}")
            if put and err.errno not in PASSING:
                # Another processor's, a folder no program may run from now, a damaged file: no use in trying it again, and
                # nothing it did, so no mark. The next start of the container looks at it afresh.
                never.add(which(path))
                then = back(own, floor, version)
                say(f"Going on with {then[1]}.", f"接着用 {then[1]}。")
                continue
            code = 126
        code = 128 - code if code < 0 else code
        lived = time.monotonic() - began
        if asked.is_set() or (code == 0 and lived >= SOON * pace and not late):
            return code
        then = choose(own, floor)
        if code == AGAIN and (then[0] != path or not again):
            again = then[0] == path and lived < SOON * pace  # the same one, asked for again: once in a row
            sweep(stay=True)
            say(f"Ducter {then[1]} is in place. Starting it.", f"Ducter {then[1]} 放好了，正在启动。")
            continue
        if late and then[0] != path:
            sweep()  # another was put in meanwhile: that one is what somebody wants now, and this one isn't told as a failure
            say(f"Ducter {then[1]} is in place. Starting it.", f"Ducter {then[1]} 放好了，正在启动。")
            continue
        if not home and not late and (not put or proven(path) or code in (0, REFUSED)):
            return code
        sweep()
        if lived >= WELL * pace:
            holds = 0
        now = time.monotonic()
        # One that isn't proven gets so many in all: it may take longer than that over each.
        deaths = [t for t in deaths if now - t < WITHIN * pace or (put and not proven(path))] + [now]
        older = code == OLDER and order(version) is not None
        if older:
            floor = max(floor or order(version), order(version))
            then = choose(own, floor)
            if then[0] != path:
                forgive(then[0])
                say(f"Ducter {version} is older than what is in the folder. Going on with {then[1]}.", f"Ducter {version} 比文件夹里的东西旧，打不开。接着用 {then[1]}。")
                continue
        elif put and not proven(path) and (late or len(deaths) >= TIMES):
            m, n = max(1, round(lived / pace / 60)), len(deaths)
            why = f"it wasn't up after {m} minutes" if late else f"it stopped {n} times (exit {code})"
            if not note(path, "bad", why):
                never.add(which(path))
            then = back(own, floor, version)
            if then[0] != path:
                say(f"Ducter {version} doesn't run here: {why}. Going back to {then[1]}.", f"Ducter {version} 在这里跑不起来：{f'过了 {m} 分钟还没好' if late else f'停了 {n} 次，退出码 {code}'}。换回 {then[1]}。")
                continue
            forgive(path)  # nothing else can open the folder
        if older or holds or len(deaths) >= TIMES:
            wait = WAITS[min(holds, len(WAITS) - 1)]
            holds += 1
            en, cn = ("Ducter is older than what is in its folder, and changed nothing", "Ducter 比它文件夹里的东西旧，打不开，什么都没动") if older else (f"Ducter stopped again (exit {code})", f"Ducter 又停了（退出码 {code}）")
            say(f"{en}. Everything is still in its folder. It is tried again in {wait // 60} minutes; until then its container only says so. "
                f"To put in the newest version, run this where your compose.yaml is: {LINE}",
                f"{cn}。东西都还在它的文件夹里。{wait // 60} 分钟后再试，这之前容器里只有这句话。"
                f"要换上最新的版本，在放 compose.yaml 的文件夹里运行：{LINE}")
            hold(wait * pace, lambda: choose(own, floor)[0], older)
        else:
            say(f"Ducter stopped (exit {code}). Starting it again.", f"Ducter 停了（退出码 {code}），正在重新启动。")
            asked.wait(len(deaths) * pace)
    return 0


if __name__ == "__main__":
    if "pick" in opts:
        print(starts(sys.argv[1]))
    elif "can" in opts:
        print("yes" if can() else "no")
    elif "once" in opts:
        once(sys.argv[1], sys.argv[2:])
    else:
        sys.exit(main(sys.argv[1], sys.argv[2:]))
