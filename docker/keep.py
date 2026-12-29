#!/usr/bin/python3 -IS
"""Runs Ducter in its container and starts it again when it dies (design/box.md "When it keeps dying").

  keep.py <program> [args]

A container that ends again and again can't be asked anything, and the updater beside it passes over it for good.
So when Ducter dies a few times in a few minutes, this holds the container up without it: it says so in the log and
on Ducter's port, stays unhealthy, lets a newer version in (docker/ducter.sh looks for this process under the name HELD, so the
port and whoever fills it have no part in that), and tries Ducter again now and then. What a dead one leaves running ends with it, as with a container's end. It runs as the folder's owner
and writes nothing anywhere.
"""
import ctypes, http.server, os, signal, sys, threading, time

TIMES, WITHIN = 3, 600  # so many deaths in so many seconds
WAITS = (300, 600, 1200, 1800)  # until it is tried again; the last one from then on
WELL = 600  # up for this long, it counts as well again
SOON = 60  # an end nobody asked for, with nothing wrong, this early is a death too
LINE = "docker compose pull && docker compose up -d --force-recreate"
HELD = b"ducter-held"

pace = 1.0
if len(sys.argv) > 1 and sys.argv[1].startswith("--pace="):  # tests: every time above, that much shorter
    pace = float(sys.argv.pop(1)[7:])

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


def run(program):
    """Ducter, until it ends: its exit code. Whatever loses its own parent meanwhile ends up here and is seen off."""
    global child
    child = os.posix_spawnp(program[0], program, os.environ, setsigdef=[signal.SIGPIPE, signal.SIGXFSZ])
    if asked.is_set():  # it came while there was nobody to pass it on to
        send(child, signal.SIGTERM)
    while True:
        pid, status = os.wait()
        if pid == child:
            child = 0
            return os.waitstatus_to_exitcode(status)


def left():
    """What Ducter left behind, never anything else's: its own descendants, which come here once their parent is gone."""
    me = str(os.getpid())
    for d in os.listdir("/proc") if os.path.isdir("/proc") else ():
        if d.isdigit():
            try:
                with open(f"/proc/{d}/stat") as f:
                    if f.read().rpartition(")")[2].split()[1] == me:
                        yield int(d)
            except (OSError, IndexError):
                pass


def sweep():
    until = time.monotonic() + 10
    while time.monotonic() < until:
        for pid in left():
            send(pid, signal.SIGKILL)
        try:
            while os.waitpid(-1, os.WNOHANG)[0]:
                pass
        except ChildProcessError:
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


def hold(seconds):
    named(HELD)
    port = None
    try:
        port = Port((os.environ.get("DUCTER_HOST", "0.0.0.0"), int(os.environ.get("DUCTER_PORT", "7777"))), Page)
        threading.Thread(target=port.serve_forever, daemon=True).start()
    except (OSError, ValueError, OverflowError) as err:
        say(f"No page on Ducter's port: {err}", f"Ducter 的端口上放不了说明页：{err}")
    asked.wait(seconds)
    if port:
        port.shutdown()
        port.server_close()
    named(b"keep.py")


def main(program):
    if sys.platform == "linux":
        ctypes.CDLL(None).prctl(36, 1, 0, 0, 0)  # PR_SET_CHILD_SUBREAPER: left() finds them
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP, signal.SIGQUIT, signal.SIGUSR1, signal.SIGUSR2):
        signal.signal(sig, pass_on)
    deaths, holds = [], 0
    while not asked.is_set():
        began = time.monotonic()
        try:
            code = run(program)
        except OSError as err:
            say(f"Ducter can't be started: {err}", f"Ducter 启动不了：{err}")
            code = 126
        code = 128 - code if code < 0 else code
        lived = time.monotonic() - began
        if asked.is_set() or (code == 0 and lived >= SOON * pace):
            return code
        sweep()
        if lived >= WELL * pace:
            holds = 0
        now = time.monotonic()
        deaths = [t for t in deaths if now - t < WITHIN * pace] + [now]
        if holds or len(deaths) >= TIMES:
            wait = WAITS[min(holds, len(WAITS) - 1)]
            holds += 1
            say(f"Ducter stopped again (exit {code}). Everything is still in its folder. It is tried again in {wait // 60} minutes; until then its container only says so. "
                f"To put in the newest version, run this where your compose.yaml is: {LINE}",
                f"Ducter 又停了（退出码 {code}）。东西都还在它的文件夹里。{wait // 60} 分钟后再试，这之前容器里只有这句话。"
                f"要换上最新的版本，在放 compose.yaml 的文件夹里运行：{LINE}")
            hold(wait * pace)
        else:
            say(f"Ducter stopped (exit {code}). Starting it again.", f"Ducter 停了（退出码 {code}），正在重新启动。")
            asked.wait(len(deaths) * pace)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
