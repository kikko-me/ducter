#!/usr/bin/python3 -IS
"""Chooses which Ducter runs in its container, runs it, and starts it again when it dies (design/box.md "It updates
itself" and "When it keeps dying").

  keep.py <the image's program> [args]          the container's own start
  keep.py --once <the image's program> [args]   a line somebody runs in it: the same choice, then that program
  keep.py --pick <the image's program>          says the choice

The image's own program runs, unless the person's folder holds a newer one that was put there over this same image
(packages/core/src/box-program.ts puts it). A newer one that doesn't come up, or dies a few times in a few minutes, is
marked and never chosen again; the one before it starts. Only when the image's own dies like that too does this hold
the container up without Ducter: a container that ends again and again can't be asked anything, and an updater beside
it passes over it for good. It says so in the log and on Ducter's port, stays unhealthy, lets a newer version in
(docker/ducter.sh looks for this process under the name HELD, so the port and whoever fills it have no part in that),
and tries Ducter again now and then. What a dead one leaves running ends with it, as with a container's end.

It runs as the folder's owner, never as root. Everything in the folder may have been written by a task: names are
matched, no file's text is read, and no link is followed.
"""
import ctypes, http.server, os, re, signal, stat, sys, threading, time

TIMES, WITHIN = 3, 600  # so many deaths in so many seconds
WAITS = (300, 600, 1200, 1800)  # until it is tried again; the last one from then on
WELL = 600  # up for this long, it counts as well again
SOON = 60  # an end nobody asked for, with nothing wrong, this early is a death too
UP_BY = 300  # a new version says it is up by then, or it is taken for one that can't
AGAIN = 75  # Ducter's own end when it has put a newer one in place (EXIT_UPDATE in packages/core/src/update.ts)
REFUSED = 3  # a worker its home doesn't want any more (EXIT_REFUSED in packages/cli/src/worker.ts)
LINE = "docker compose pull && docker compose up -d --force-recreate"
HELD = b"ducter-held"

opts = {"pace": "1", "data": os.environ.get("DUCTER_DATA_DIR") or "/data/.ducter", "mark": "/etc/ducter-image"}
while len(sys.argv) > 1 and sys.argv[1].startswith("--"):  # before the program only; all but once and pick are for tests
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


never = set()  # those whose mark couldn't be written: not again while this runs


def pick(own):
    """The program to run and its version: the image's, or the newest good one put in the folder over this image."""
    base = image()
    best = (order(base), own, base)
    if best[0] is None or os.geteuid() == 0:
        return own, base
    fds = []

    def into(name, at=None):
        fds.append(os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=at))
        if os.fstat(fds[-1]).st_uid != os.geteuid():
            raise OSError(f"{name} is somebody else's")
        return fds[-1]

    try:
        here = into(base, into("program", into(opts["data"])))
        for v in os.listdir(here):
            o = order(v)
            path = os.path.join(opts["data"], "program", base, v, "ducter")
            if o is None or o <= best[0] or path in never:
                continue
            try:
                d = into(v, here)
                f = os.stat("ducter", dir_fd=d, follow_symlinks=False)
                if stat.S_ISREG(f.st_mode) and f.st_uid == os.geteuid() and f.st_size and f.st_mode & 0o100 and not {"bad", "no"} & set(os.listdir(d)):
                    best = (o, path, v)
            except OSError:
                pass
    except OSError:
        pass
    finally:
        for fd in fds:
            os.close(fd)
    return best[1], best[2]


def note(path, name, text=""):
    """A mark beside a program of the folder."""
    try:
        fd = os.open(os.path.join(os.path.dirname(path), name), os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(text)
            f.flush()
            os.fsync(fd)
        return True
    except OSError as err:
        say(f"Couldn't write {name}: {err}", f"写不了 {name}：{err}")
        return False


def proven(path):
    return os.path.lexists(os.path.join(os.path.dirname(path), "ok"))


def alive():
    """Changes when a Ducter says it is up (writeAlive in packages/core/src/update.ts)."""
    try:
        s = os.stat(os.path.join(opts["data"], "updates", "alive.json"), follow_symlinks=False)
        return s.st_ino, s.st_mtime_ns
    except OSError:
        return None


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


def run(program, new=False):
    """Ducter, until it ends: its exit code, and whether it was ended here because it never came up. Whatever loses its
    own parent meanwhile ends up here and is seen off."""
    global child
    was, late = alive(), threading.Event()
    env = {**os.environ, "DUCTER_KEPT": str(os.getpid())}  # it may end with AGAIN: somebody starts it again
    child = pid = os.posix_spawnp(program[0], program, env, setsigdef=[signal.SIGPIPE, signal.SIGXFSZ])
    if asked.is_set():  # it came while there was nobody to pass it on to
        send(child, signal.SIGTERM)

    def watch():
        end = time.monotonic() + UP_BY * pace
        while child == pid and not asked.wait(pace):
            if alive() not in (was, None):
                note(program[0], "ok")
                return
            if time.monotonic() > end:
                late.set()
                send(pid, signal.SIGTERM)
                asked.wait(10 * pace)
                if child == pid and not asked.is_set():
                    send(pid, signal.SIGKILL)
                return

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
    "zh-Hans": ("Ducter 一启动就停，已经连着好几次",
                "你的东西都还在文件夹里。它会隔一阵自己再试，跑起来后这个页面就没了。",
                "要换上最新的版本，在放 compose.yaml 的文件夹里运行下面这行，那个文件里的都会重启：",
                "为什么停，写在它的日志里："),
}


class Page(http.server.BaseHTTPRequestHandler):
    timeout = 5
    server_version, sys_version = "Ducter", ""

    def do_GET(self):
        cn = zh() if os.environ.get("DUCTER_LOCALE") else self.headers.get("accept-language", "").lower().startswith("zh")
        lang = "zh-Hans" if cn else "en"
        h, a, b, c = WORDS[lang]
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


def hold(seconds, own, path):
    """Until it is tried again, or a newer one is there."""
    named(HELD)
    port = None
    try:
        port = Port((os.environ.get("DUCTER_HOST", "0.0.0.0"), int(os.environ.get("DUCTER_PORT", "7777"))), Page)
        threading.Thread(target=port.serve_forever, daemon=True).start()
    except (OSError, ValueError, OverflowError) as err:
        say(f"No page on Ducter's port: {err}", f"Ducter 的端口上放不了说明页：{err}")
    until = time.monotonic() + seconds
    while time.monotonic() < until and not asked.wait(min(2, seconds)) and pick(own)[0] == path:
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
    home = args[:1] == ["up"]  # else it does tasks for another Ducter: nobody opens a page here, and Docker starts it again
    deaths, holds, last = [], 0, None
    while not asked.is_set():
        path, version = pick(own)
        put = path != own
        if path != last:
            deaths, holds, last = [], 0, path
        began, late = time.monotonic(), False
        try:
            code, late = run([path, *args], put and not proven(path))
        except OSError as err:
            say(f"Ducter can't be started: {err}", f"Ducter 启动不了：{err}")
            code = 126
        code = 128 - code if code < 0 else code
        lived = time.monotonic() - began
        if asked.is_set() or (code == 0 and lived >= SOON * pace and not late):
            return code
        if code == AGAIN and pick(own)[0] != path:
            sweep(stay=True)
            say(f"Ducter {pick(own)[1]} is in place. Starting it.", f"Ducter {pick(own)[1]} 放好了，正在启动。")
            continue
        if not home and not late and (not put or code in (0, REFUSED)):
            return code
        sweep()
        if lived >= WELL * pace:
            holds = 0
        now = time.monotonic()
        deaths = [t for t in deaths if now - t < WITHIN * pace] + [now]
        if put and (late or len(deaths) >= TIMES):
            why = f"it wasn't up after {UP_BY // 60} minutes" if late else f"it stopped {len(deaths)} times (exit {code})"
            if not note(path, "bad", why):
                never.add(path)
            back = pick(own)[1]
            say(f"Ducter {version} doesn't run here: {why}. Going back to {back}.", f"Ducter {version} 在这里跑不起来（退出码 {code}），换回 {back}。")
        elif holds or len(deaths) >= TIMES:
            wait = WAITS[min(holds, len(WAITS) - 1)]
            holds += 1
            say(f"Ducter stopped again (exit {code}). Everything is still in its folder. It is tried again in {wait // 60} minutes; until then its container only says so. "
                f"To put in the newest version, run this where your compose.yaml is: {LINE}",
                f"Ducter 又停了（退出码 {code}）。东西都还在它的文件夹里。{wait // 60} 分钟后再试，这之前容器里只有这句话。"
                f"要换上最新的版本，在放 compose.yaml 的文件夹里运行：{LINE}")
            hold(wait * pace, own, path)
        else:
            say(f"Ducter stopped (exit {code}). Starting it again.", f"Ducter 停了（退出码 {code}），正在重新启动。")
            asked.wait(len(deaths) * pace)
    return 0


if __name__ == "__main__":
    if "pick" in opts:
        print(pick(sys.argv[1])[0])
    elif "once" in opts:
        once(sys.argv[1], sys.argv[2:])
    else:
        sys.exit(main(sys.argv[1], sys.argv[2:]))
