"""Runs a command in a terminal of its own and types into it.

usage: terminal.py STEPS COMMAND [ARG...]

STEPS is a JSON list of [text, keys]: each step waits until its text shows, then types its keys.
Prints JSON: the command's exit code (null if it had to be stopped), what the terminal was sent,
and the texts that never showed.
"""

import json
import os
import pty
import select
import signal
import sys
import time

LIMIT = 10

steps = [(text.encode(), keys.encode()) for text, keys in json.loads(sys.argv[1])]
pid, terminal = pty.fork()
if pid == 0:
    os.execv(sys.argv[2], sys.argv[2:])

out = b""
seen = 0
stop = time.time() + LIMIT
while True:
    ready, _, _ = select.select([terminal], [], [], max(0, stop - time.time()))
    if not ready:
        # The command leads a process group of its own, so this stops what it started too.
        os.killpg(pid, signal.SIGKILL)
        break
    try:
        chunk = os.read(terminal, 65536)
    except OSError:
        chunk = b""
    if not chunk:
        break
    out += chunk
    while steps:
        at = out.find(steps[0][0], seen)
        if at < 0:
            break
        seen = at + len(steps[0][0])
        os.write(terminal, steps.pop(0)[1])

status = os.waitpid(pid, 0)[1]
code = os.WEXITSTATUS(status) if os.WIFEXITED(status) else None
json.dump({"code": code, "out": out.decode("utf-8", "replace"), "unseen": [text.decode() for text, _ in steps]}, sys.stdout)
