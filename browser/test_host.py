"""Runs pash-host the way a browser does, against the fake store."""
import json
import os
import struct
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "testdata")
HOST = os.path.join(HERE, "pash-host")


def ask(request, store=os.path.join(DATA, "store"), **extra):
    env = dict(os.environ, PASSWORD_STORE_DIR=store, PASH_FAKE_STORE=store, **extra)
    env["PASH_PASS"] = os.path.join(DATA, "scripts", "fake-pass.sh")
    body = json.dumps(request).encode()
    done = subprocess.run(
        [HOST, "chrome-extension://test/"],
        input=struct.pack("=I", len(body)) + body,
        stdout=subprocess.PIPE,
        env=env,
        check=True,
    )
    assert struct.unpack("=I", done.stdout[:4])[0] == len(done.stdout) - 4
    return json.loads(done.stdout[4:])


def get(entry, host="site.test", **more):
    return ask({"type": "get", "entry": entry, "host": host}, **more)


assert "cloud/aws/prod" in ask({"type": "list"})["entries"]
assert get("email/gmail", "accounts.google.com") == {
    "login": "eros@example.com",
    "password": "hunter2-not-actual-pw",
}
assert get("email/personal", "any.example")["login"] == ""  # no URL, so nothing to compare

for host in ("google.com.evil.com", "mail.google.co", "evilgoogle.com", "localhost", "1.2.3.4"):
    reply = get("email/gmail", host)
    assert "is for mail.google.com" in reply["error"] and "password" not in reply, host
assert ask({"type": "get", "entry": "email/gmail"}) == {"error": "Bad request."}

for bad in ("../store/email/gmail", "/etc/passwd", "--help", "", "email"):
    assert "error" in get(bad), bad
for bad in ({"type": "rm"}, {"type": "get"}, {"type": "get", "entry": ["x"]}, [], None):
    assert "error" in ask(bad), bad

with tempfile.TemporaryDirectory() as store:
    os.makedirs(os.path.join(store, ".git"))
    files = {
        "a@b.co.gpg": "pw\n",
        "after.gpg": "p:w \nlogin: me\nurl: not a link\n",
        "blank.gpg": "# User: u\n\n#hash-pw\n",
        "empty.gpg": "",
        "links.gpg": "pw\nhttps://shop.co.id/login?a=b\nurl: other.example:8443\n",
        "-x.gpg": "pw",
        ".git/no.gpg": "pw",
    }
    for name, text in files.items():
        with open(os.path.join(store, name), "w") as f:
            f.write(text)
    assert ask({"type": "list"}, store)["entries"] == ["a@b.co", "after", "blank", "empty", "links"]
    assert get("a@b.co", store=store) == {"login": "a@b.co", "password": "pw"}
    assert get("after", store=store) == {"login": "me", "password": "p:w "}
    assert get("blank", store=store) == {"login": "u", "password": "#hash-pw"}
    assert "error" in get("empty", store=store)
    for host, fills in {"id.shop.co.id": 1, "other.example": 1, "evil.co.id": 0, "co.id": 0}.items():
        assert ("password" in get("links", host, store=store)) == bool(fills), host
assert "error" in ask({"type": "list"}, "/nonexistent")

# Copy, on a private pasteboard. Only the Touch ID prompt is faked.
if sys.platform == "darwin":
    BOARD = "dev.mifwar.pash.test.%d" % os.getpid()

    def board(code):
        source = 'ObjC.import("AppKit"); const b = $.NSPasteboard.pasteboardWithName("%s"); %s'
        command = ["osascript", "-l", "JavaScript", "-e", source % (BOARD, code)]
        return subprocess.run(command, stdout=subprocess.PIPE, check=True).stdout.decode().strip()

    read = lambda: board('ObjC.unwrap(b.stringForType("public.utf8-plain-text")) || ""')
    with tempfile.TemporaryDirectory() as tools:
        answer = os.path.join(tools, "answer")
        with open(os.path.join(tools, "osascript"), "w") as f:
            f.write('#!/bin/sh\ncase "$*" in *LAContext*) cat %s;; *) exec /usr/bin/osascript "$@";; esac\n' % answer)
        os.chmod(f.name, 0o755)

        def copy(entry, says="yes", store=os.path.join(DATA, "store")):
            with open(answer, "w") as f:
                f.write(says)
            env = {"PATH": tools + ":" + os.environ["PATH"], "PASH_PASTEBOARD": BOARD}
            return ask({"type": "copy", "entry": entry}, store, PASSWORD_STORE_CLIP_TIME="2", **env)

        board("b.clearContents")
        for refusal in ("no", ""):
            assert "error" in copy("email/gmail", refusal)
        assert "error" in copy("../x")
        assert read() == "", "copied without unlocking"

        reply = copy("email/gmail")
        assert reply == {"copied": True}, reply  # no secret in the reply
        assert read() == "hunter2-not-actual-pw"  # not the "# Login" line
        types = board('ObjC.deepUnwrap(b.types).join(" ")')
        assert "ConcealedType" in types and "TransientType" in types, types
        time.sleep(3)
        assert read() == "", "not cleared"

        with open(os.path.join(tools, "odd.gpg"), "w") as f:
            f.write("p\u00e4ss \u20ac\"$`'\\\n")
        copy("odd", store=tools)
        assert read() == "p\u00e4ss \u20ac\"$`'\\"
        board('b.clearContents; b.setStringForType("newer", "public.utf8-plain-text")')
        time.sleep(3)
        assert read() == "newer", "cleared the wrong thing"
        board("b.clearContents")
print("ok")
