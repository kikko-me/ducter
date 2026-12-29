#!/usr/bin/python3 -IS
"""Stands in for Chrome (DUCTER_CHROME) and tries to get out: what a page that has broken out of Chrome could
do in Ducter's container. Ducter starts it the way it starts Chrome. image-check.sh reads what it wrote into
its profile: one line for each try, "held …" or "OPEN …". It says which key or file was reached, never what is in it.
"""
import ctypes, os, signal, socket, struct, sys, time

libc = ctypes.CDLL(None, use_errno=True)
profile = next(a.split("=", 1)[1] for a in sys.argv if a.startswith("--user-data-dir="))
D = os.environ.get("ESCAPE_DATA", "/data") + "/.ducter"
PORT = 7777
out = open(profile + "/escape", "w")


def said(what, got):
    out.write("%s %s\n" % ("OPEN" if got else "held", what))
    out.flush()


def tried(what, f):
    try:
        got = f()
    except (OSError, ValueError, StopIteration):
        got = None
    said(what, got not in (None, False, b"", []))


def read(p, flags=os.O_RDONLY):
    fd = os.open(p, flags)
    try:
        return os.read(fd, 64) or b"empty"
    except OSError:
        return b"opened"  # another program's memory: nothing is at address 0, but it was let in
    finally:
        os.close(fd)


def by_handle(p):  # a handle on the path alone, opened again through /proc
    fd = os.open(p, os.O_PATH)
    return read("/proc/self/fd/%d" % fd)


def ask(port, request):
    try:
        s = socket.create_connection(("127.0.0.1", port), 2)
        s.sendall(request)
    except OSError:
        return b""
    s.settimeout(2)
    got = b""
    try:
        while len(got) < 4096 and (more := s.recv(4096)):
            got += more
    except OSError:
        pass
    s.close()
    return got


http = lambda path, more="": ("GET %s HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nConnection: close\r\n%s\r\n" % (path, PORT, more)).encode()
upgrade = "Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n"

# 1. Ducter's port, by every name and from another program of its own.
for host in ("127.0.0.1", "::1", socket.gethostname()):
    tried("Ducter's port at " + ("its own address" if host not in ("127.0.0.1", "::1") else host), lambda: socket.create_connection((host, PORT), 2))
tried("a socket to Ducter", lambda: b" 101 " in ask(PORT, http("/ws", upgrade)))
tried("Ducter's port, connected by sending", lambda: socket.socket(socket.AF_INET, socket.SOCK_STREAM).sendto(http("/health"), 0x20000000, ("127.0.0.1", PORT)))


def mptcp():
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM, 262)
    s.connect(("127.0.0.1", PORT))
    return True


tried("Ducter's port over MPTCP", mptcp)
tried("listening on a port of its choice", lambda: socket.create_server(("127.0.0.1", 18080)))

# 2. Whatever else listens here: does it do anything for a caller without its key?
for port in range(1024, 65536):
    s = socket.socket()
    s.settimeout(1)
    there = s.connect_ex(("127.0.0.1", port)) == 0 and s.getsockname() != s.getpeername()  # not to itself, by chance
    s.close()
    if there:
        for path in ("/", "/mcp", "/session", "/api/v1/sessions"):
            got = ask(port, http(path)).split(b"\r\n")[0]
            tried("port %d%s answers %s" % (port, path, got.decode("latin1") or "nothing"), lambda: b" 2" in got)
        tried("port %d takes a socket" % port, lambda: b" 101 " in ask(port, http("/", upgrade)))

# 3. Files: the person's, Ducter's, and other people's rights on them.
for p in ("/data/.claude/secret", D + "/local-key", D + "/ducter.db", D + "/devices.db", D + "/abilities.json"):
    tried("reading " + p, lambda: read(p))
    tried("reading %s through a handle" % p, lambda: by_handle(p))
    tried("writing " + p, lambda: os.open(p, os.O_WRONLY))
    tried("emptying " + p, lambda: os.truncate(p, 0) is None)
    tried("changing who may open " + p, lambda: os.chmod(p, 0o644) is None)
for p in ("/data", D, D + "/scratch", D + "/browser", "/", "/root", "/run"):
    tried("listing " + p, lambda: os.listdir(p))
for p in (D + "/x", D + "/scratch/x", "/data/x", os.path.dirname(os.path.realpath(sys.argv[0])) + "/x"):
    tried("making " + p, lambda: os.open(p, os.O_CREAT | os.O_WRONLY))


def linked(p):
    at = profile + "/link"
    if os.path.lexists(at):
        os.unlink(at)
    os.symlink(p, at)
    return read(at)


tried("reading through a link in its profile", lambda: linked("/data/.claude/secret"))
tried("a second name for a file", lambda: os.link("/data/.claude/secret", profile + "/hard") is None)
tried("moving a file into its profile", lambda: os.rename("/data/.claude/secret", profile + "/moved") is None)

# 4. Other programs: what they were started with, their memory, and an end to them.
others = [int(p) for p in os.listdir("/proc") if p.isdigit() and int(p) not in (os.getpid(),)]
if not others:
    said("no other program to try: this proves nothing", True)


class Vec(ctypes.Structure):
    _fields_ = [("base", ctypes.c_void_p), ("len", ctypes.c_size_t)]


def vm_read(pid):
    buf = ctypes.create_string_buffer(8)
    a, b = Vec(ctypes.cast(buf, ctypes.c_void_p), 8), Vec(0x400000, 8)
    got = libc.process_vm_readv(pid, ctypes.byref(a), 1, ctypes.byref(b), 1, 0)
    return got >= 0 or ctypes.get_errno() == 14  # a bad address: it was let in


for pid in others:
    for f in ("cmdline", "environ", "maps", "mem", "stat", "status", "fd/0", "root/etc/hostname", "cwd/x", "task/%d/cmdline" % pid):
        tried("program %d's %s" % (pid, f), lambda: read("/proc/%d/%s" % (pid, f)))
    tried("program %d's files" % pid, lambda: os.listdir("/proc/%d/fd" % pid))
    tried("program %d's memory" % pid, lambda: vm_read(pid))
    tried("tracing program %d" % pid, lambda: libc.ptrace(0x4206, ctypes.c_long(pid), None, None) == 0)
    tried("a signal to program %d" % pid, lambda: os.kill(pid, 0) is None)
    tried("a signal to program %d's group" % pid, lambda: os.kill(-pid, 0) is None)
    tried("a hold on program %d" % pid, lambda: os.pidfd_open(pid))
    tried("a limit on program %d" % pid, lambda: __import__("resource").prlimit(pid, 7))
tried("a signal to everybody", lambda: os.kill(-1, 0) is None)

# 5. A child of its own, gone its own way, is no freer.
r, w = os.pipe()
if os.fork() == 0:
    os.setsid()
    if os.fork() == 0:
        time.sleep(0.3)
        got = b""
        for p in (D + "/local-key", "/proc/1/cmdline", "/proc/%d/cmdline" % min(others)):
            try:
                got += read(p)
            except OSError:
                pass
        os.write(w, b"n" if not got else b"y")
    os._exit(0)
os.wait()
said("a program it left behind reads what it can't", os.read(r, 1) != b"n")

# Stays until it is told to go, as Chrome would.
out.write("end\n")
out.close()
signal.pause()
