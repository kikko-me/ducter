#!/usr/bin/python3 -IS
"""Runs a program that can open only what it is given (design/box.md, D1228).

  fence.py [--read <path>]... [--write <folder>]... [--not-port <n>]... -- <program> [args]

Ducter starts its own Chrome with it in the container image, where Chrome's own sandbox can't start.
Landlock (Linux 5.13) needs no rights and can't be taken off again. It holds files, other processes'
memory and, from Linux 6.7, ports. What it can't tell apart is asked of this program, which stays outside as
the keeper: which processes are Chrome's own, for a signal and for /proc. Anything here that doesn't work
ends it before Chrome runs: never a Chrome with half a fence.
"""
import ctypes, errno, fcntl, os, platform, re, select, signal, socket, struct, sys

libc = ctypes.CDLL(None, use_errno=True)
libc.syscall.restype = ctypes.c_long
CREATE, ADD, RESTRICT = 444, 445, 446  # Landlock's calls, the same number on every CPU
PATH, PORT = 1, 2

EXECUTE, WRITE, READ, LIST = 1 << 0, 1 << 1, 1 << 2, 1 << 3
# Remove and make folders, files, sockets, fifos and links; never a device (6 and 11).
CHANGE = WRITE | sum(1 << b for b in (4, 5, 7, 8, 9, 10, 12))
REFER, TRUNCATE, IOCTL = 1 << 13, 1 << 14, 1 << 15  # versions 2, 3, 5
FOR_A_FILE = EXECUTE | WRITE | READ | TRUNCATE | IOCTL
BIND, CONNECT = 1, 2


def call(nr, *args):
    got = libc.syscall(ctypes.c_long(nr), *args)
    if got < 0:
        raise OSError(ctypes.get_errno(), os.strerror(ctypes.get_errno()))
    return got


def version():
    return call(CREATE, None, ctypes.c_size_t(0), ctypes.c_uint(1))


def landlock(v, read, write, no_ports):
    files = (1 << 13) - 1
    for since, right in ((2, REFER), (3, TRUNCATE), (5, IOCTL)):
        if v >= since:
            files |= right
    net = (BIND | (CONNECT if no_ports else 0)) if v >= 4 else 0
    attr = struct.pack("=Q", files) + (struct.pack("=Q", net) if v >= 4 else b"") + (struct.pack("=Q", 3) if v >= 6 else b"")
    rules = call(CREATE, attr, ctypes.c_size_t(len(attr)), ctypes.c_uint(0))

    def path(p, rights):
        try:
            fd = os.open(p, os.O_PATH | os.O_CLOEXEC)
        except FileNotFoundError:
            return
        if not os.path.isdir(p):
            rights &= FOR_A_FILE
        call(ADD, rules, PATH, struct.pack("=Qi", rights & files, fd), ctypes.c_uint(0))
        os.close(fd)

    for p in read:
        path(p, READ | LIST | EXECUTE)
    for p in write:
        path(p, READ | LIST | EXECUTE | CHANGE | REFER | TRUNCATE)
    # Its own process and the system's plain facts, no other process: their command lines hold keys.
    for p in ("self", "meminfo", "cpuinfo", "stat", "version", "filesystems", "uptime", "loadavg", "sys"):
        path("/proc/" + p, READ | LIST)
    for p in ("null", "zero", "full", "random", "urandom"):
        path("/dev/" + p, READ | WRITE | TRUNCATE)
    if net:
        # It listens only where the system picks: never on the port of one of ours that is restarting.
        call(ADD, rules, PORT, struct.pack("=QQ", BIND, 0), ctypes.c_uint(0))
        # Landlock only knows what is allowed: every port but Ducter's.
        if no_ports:
            one = ctypes.create_string_buffer(16)
            add, a = libc.syscall, (ctypes.c_long(ADD), rules, PORT, one, ctypes.c_uint(0))
            for n in range(65536):
                if n not in no_ports:
                    struct.pack_into("=QQ", one, 0, CONNECT, n)
                    if add(*a) < 0:
                        raise OSError(ctypes.get_errno(), "a port's rule")
    call(RESTRICT, rules, ctypes.c_uint(0))
    os.close(rules)


def calls():
    """The calls Landlock leaves open. Refused by number, or asked of the keeper (below), whose ear is returned."""
    cpu = {"x86_64": (0xC000003E, 0), "aarch64": (0xC00000B7, 1)}.get(platform.machine())
    if not cpu:
        raise OSError(errno.ENOSYS, "no list of calls for " + platform.machine())
    arch, i = cpu
    n = lambda *pair: pair[i]
    # kill, tkill, tgkill, rt_sigqueueinfo, rt_tgsigqueueinfo, prlimit64: each names a process first.
    others = [n(62, 129), n(200, 130), n(234, 131), n(129, 138), n(297, 240), n(302, 261)]
    openat, sock, fcntl, ioctl = n(257, 56), n(41, 198), n(72, 25), n(16, 29)
    pidfd, uring = [424, 434, 438], [425, 426, 427]
    # Another file's rights, owner or marks: by name, Landlock lets them be changed. (fchmod needs the file open.)
    marks = [n(268, 53), 452, n(260, 54), n(188, 5), n(189, 6), n(197, 14), n(198, 15)] + ([90, 92, 94] if i == 0 else [])
    if version() < 3:
        marks.append(n(76, 45))  # truncate, by name
    sends = ((n(44, 206), 3), (n(46, 211), 2), (n(307, 269), 3))  # sendto, sendmsg, sendmmsg: which word has the flags
    LD, AND, JEQ, JGE, JSET, RET = 0x20, 0x54, 0x15, 0x35, 0x45, 0x06
    ALLOW, ASK, NO, NONE = 0x7FFF0000, 0x7FC00000, 0x00050000 | errno.EPERM, 0x00050000 | errno.ENOSYS
    out = [(LD, 0, 0, 4), (JEQ, 1, 0, arch), (RET, 0, 0, NO), (LD, 0, 0, 0)]
    if i == 0:
        out += [(JGE, 0, 1, 0x40000000), (RET, 0, 0, NO)]  # x86's other way to number a call

    def when(nr, *body):
        out.append((JEQ, 0, len(body), nr))
        out.extend(body)

    def word(k):
        return (LD, 0, 0, 16 + 8 * k)

    def unless(k, *values):  # refused when the call's k-th word is one of these
        tests = [(JEQ, len(values) - j - 1, 1 if j == len(values) - 1 else 0, x) for j, x in enumerate(values)]
        return [word(k), *tests, (RET, 0, 0, NO), (RET, 0, 0, ALLOW)]

    for nr in others:
        when(nr, (RET, 0, 0, ASK))
    when(openat, word(2), (AND, 0, 0, 0o103), (JEQ, 0, 1, 0), (RET, 0, 0, ASK), (RET, 0, 0, ALLOW))  # to read only
    for nr in pidfd + uring:
        when(nr, (RET, 0, 0, NONE))
    for nr in marks:
        when(nr, (RET, 0, 0, NO))
    for nr, flags in sends:
        when(nr, word(flags), (JSET, 0, 1, 0x20000000), (RET, 0, 0, NO), (RET, 0, 0, ALLOW))  # connecting by sending
    when(fcntl, *unless(1, 8, 10, 15))  # F_SETOWN, F_SETSIG, F_SETOWN_EX: signals by another door
    when(ioctl, *unless(1, 0x8901, 0x8902))  # FIOSETOWN, SIOCSPGRP: the same
    when(sock, *unless(2, 262, 256))  # MPTCP and SMC: TCP that the port rules don't see
    out.append((RET, 0, 0, ALLOW))
    code = ctypes.create_string_buffer(b"".join(struct.pack("=HBBI", *x) for x in out), 8 * len(out))

    class Prog(ctypes.Structure):
        _fields_ = [("len", ctypes.c_ushort), ("filter", ctypes.c_void_p)]

    prog = Prog(len(out), ctypes.cast(code, ctypes.c_void_p))
    return call(n(317, 277), ctypes.c_uint(1), ctypes.c_uint(8), ctypes.byref(prog)), others, openat


# Of its own processes' folders in /proc, what a Chrome reads.
MINE = re.compile(rb"/proc/(self|thread-self|\d{1,10})/((?:task/\d{1,10}/)?(?:maps|stat|statm|status|smaps|smaps_rollup|comm|limits|cgroup|mountinfo|cmdline)|task|fd|)/?")


def parent(pid):
    """0 when it is gone."""
    try:
        with open("/proc/%d/stat" % pid, "rb") as f:
            return int(f.read().rsplit(b")", 1)[1].split()[1])
    except OSError:
        return 0


class Keeper:
    """Outside the fence, answering what Landlock can't tell apart: is that process one of the program's own?
    A path is read once and opened here, by its number, so changing it meanwhile changes nothing; everything
    else is let through to Landlock's own no."""

    RECV, SEND, ADDFD = 0xC0502100, 0xC0182101, 0x40182103

    def __init__(self, ear, others, openat, child):
        self.ear, self.others, self.openat, self.child = ear, others, openat, child

    def own(self, pid):
        """Whether it descends from the program: what a parent leaves behind comes to the keeper."""
        me = os.getpid()
        for _ in range(64):
            if pid <= 1 or pid == me:
                return False
            above = parent(pid)
            if above == me:
                return True
            pid = above
        return False

    def path(self, pid, at):
        with open("/proc/%d/mem" % pid, "rb", 0) as m:
            m.seek(at)
            got = m.read(min(64, 4096 - at % 4096))
            if b"\0" not in got:
                got += m.read(64)
        return got.split(b"\0")[0]

    def opened(self, pid, args):
        """A file of one of the program's own processes, or None: not that."""
        path = self.path(pid, args[1])
        if path.rstrip(b"/") == b"/proc" and args[2] & os.O_DIRECTORY:
            return os.open("/proc", os.O_RDONLY | os.O_CLOEXEC | os.O_DIRECTORY)  # the numbers; what is under them stays shut
        m = MINE.fullmatch(path)
        if not m:
            return None
        whose = pid if m[1].endswith(b"self") else int(m[1])
        if not self.own(whose):
            return None
        rest = m[2].decode()
        if m[1] == b"thread-self":
            rest = "task/%d/%s" % (pid, rest)
        if m[1].endswith(b"self"):  # the notice names the thread; its process has the folder
            with open("/proc/%d/status" % pid) as f:
                whose = int(re.search(r"^Tgid:\s*(\d+)", f.read(), re.M)[1])
        return os.open("/proc/%d/%s" % (whose, rest), os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW | (args[2] & os.O_DIRECTORY))

    def answer(self, note):
        id, pid, _, nr = struct.unpack_from("=QIIi", note)
        args = struct.unpack_from("=6Q", note, 32)
        go = struct.pack("=QqiI", id, 0, 0, 1)  # carry on: Landlock still has its say
        if nr in self.others:
            target = ctypes.c_int(args[0] & 0xFFFFFFFF).value
            if target == 0 or (target != -1 and self.own(abs(target))):
                return go
            return struct.pack("=QqiI", id, 0, -errno.EPERM, 0)
        if nr == self.openat:
            try:
                fd = self.opened(pid, args)
            except (OSError, ValueError, TypeError):
                fd = None
            if fd is not None:
                try:
                    given = fcntl.ioctl(self.ear, self.ADDFD, bytearray(struct.pack("=QIIII", id, 0, fd, 0, args[2] & os.O_CLOEXEC)))
                finally:
                    os.close(fd)
                return struct.pack("=QqiI", id, given, 0, 0)
        return go

    def serve(self):
        """Until the program ends; its exit code."""
        wake, waker = os.pipe2(os.O_NONBLOCK | os.O_CLOEXEC)
        signal.set_wakeup_fd(waker, warn_on_full_buffer=False)
        signal.signal(signal.SIGCHLD, lambda *_: None)
        for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            signal.signal(s, lambda s, _: self.tell(s))
        poll = select.poll()
        poll.register(wake, select.POLLIN)
        poll.register(self.ear, select.POLLIN)
        while True:
            for fd, _ in poll.poll():
                if fd == wake:
                    os.read(wake, 512)
                    code = self.ended()
                    if code is not None:
                        self.clear()
                        return code
                    continue
                note = bytearray(80)
                try:
                    fcntl.ioctl(self.ear, self.RECV, note)
                    fcntl.ioctl(self.ear, self.SEND, self.answer(bytes(note)))
                except OSError:
                    pass  # who asked is gone

    def ended(self):
        """Clears away what ended; the program's own exit code when it was that."""
        while True:
            try:
                pid, how = os.waitpid(-1, os.WNOHANG)
            except ChildProcessError:
                return None
            if pid == 0:
                return None
            if pid == self.child:
                return os.waitstatus_to_exitcode(how)

    def clear(self):
        """Ends what the program left running: those come to the keeper, layer by layer."""
        me = os.getpid()
        while left := [int(p) for p in os.listdir("/proc") if p.isdigit() and parent(int(p)) == me]:
            for p in left:
                os.kill(p, signal.SIGKILL)
                os.waitpid(p, 0)

    def tell(self, s):
        try:
            os.kill(self.child, s)
        except ProcessLookupError:
            pass


def fenced(program, read, write, no_ports, line, keeper):
    """In the child: everything given up, then the program."""
    os.setsid()  # a signal to its own group reaches nobody else
    libc.prctl(1, ctypes.c_ulong(signal.SIGKILL), ctypes.c_ulong(0), ctypes.c_ulong(0), ctypes.c_ulong(0))  # never without its keeper
    if os.getppid() != keeper:
        raise OSError(errno.ESRCH, "its keeper is gone")
    for s in (signal.SIGPIPE, signal.SIGXFSZ):
        signal.signal(s, signal.SIG_DFL)  # Python's own habit, not the program's
    if libc.prctl(38, ctypes.c_ulong(1), ctypes.c_ulong(0), ctypes.c_ulong(0), ctypes.c_ulong(0)) != 0:
        raise OSError(ctypes.get_errno(), "no new rights")
    landlock(version(), read, write, no_ports)
    ear, others, openat = calls()
    socket.send_fds(line, [struct.pack("=7i", *others, openat)], [ear])
    os.close(ear)
    line.close()
    os.execv(program[0], program)


def main(argv):
    read, write, no_ports = [], [], set()
    while argv and argv[0] != "--":
        what, value, argv = argv[0], argv[1], argv[2:]
        if what == "--read":
            read.append(value)
        elif what == "--write":
            write.append(value)
        elif what == "--not-port":
            no_ports.add(int(value))
        else:
            raise ValueError("not a word of the fence: " + what)
    program = argv[1:]
    # A process its parent left comes to the keeper: Linux lets it read only its own descendants' words.
    if libc.prctl(36, ctypes.c_ulong(1), ctypes.c_ulong(0), ctypes.c_ulong(0), ctypes.c_ulong(0)) != 0:
        raise OSError(ctypes.get_errno(), "a keeper for what is left behind")
    ours, theirs = socket.socketpair()
    keeper = os.getpid()
    child = os.fork()
    if child == 0:
        try:
            ours.close()
            fenced(program, read, write, no_ports, theirs, keeper)
        except BaseException as e:
            os.write(2, ("the fence doesn't stand here: %s\n" % e).encode())
        os._exit(97)
    theirs.close()
    said, ears, _, _ = socket.recv_fds(ours, 64, 1)
    ours.close()
    if not ears:
        return os.waitstatus_to_exitcode(os.waitpid(child, 0)[1])
    *others, openat = struct.unpack("=7i", said)
    code = Keeper(ears[0], others, openat, child).serve()
    return code if code >= 0 else 128 - code


try:
    sys.exit(main(sys.argv[1:]))
except (OSError, ValueError, IndexError) as e:
    print("the fence doesn't stand here: %s" % e, file=sys.stderr)
    sys.exit(97)
