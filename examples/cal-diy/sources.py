"""Materialise a small, pinned Cal.diy source tree per revision. No git checkout or API token."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / ".cache"
PINS = json.loads((ROOT / "sources.json").read_text())
PATCH = ".yarn/patches/dayjs-npm-1.11.4-97921cd375.patch"


def blob(data):
    return subprocess.check_output(["git", "hash-object", "--stdin"], input=data).decode().strip()


def prepare():
    for side, entry in PINS.items():
        for name, expected in entry["files"].items():
            target = CACHE / side / name
            if target.exists():
                data = target.read_bytes()
            else:
                url = f"https://raw.githubusercontent.com/{entry['repository']}/{entry['commit']}/{name}"
                data = subprocess.check_output([
                    "curl", "--fail", "--silent", "--show-error", "--proto", "=https",
                    "--max-time", "30", "--retry", "2", url
                ])
            if blob(data) != expected:
                raise ValueError(f"Unexpected source for {side}/{name}")
            if not target.exists():
                target.parent.mkdir(exist_ok=True, parents=True)
                target.write_bytes(data)
        print(f"Verified {len(entry['files'])} files from {side} {entry['commit'][:8]}")

    # Both revisions have the same single-line Day.js patch. Only change the example's own installation.
    if PINS["base"]["files"][PATCH] != PINS["head"]["files"][PATCH]:
        raise ValueError("The dependency changed. Run the two revisions with separate dependencies.")
    plugin = ROOT / "node_modules/dayjs/plugin/timezone.js"
    if not plugin.resolve().is_relative_to(ROOT):
        raise ValueError("Install dependencies inside this example")
    original = "fb6112a96f03f53ba78162ac323dce17f635161d"
    patched = "991e4e5410a32f5a69cb6e0e9476a9c529657aae"
    if blob(plugin.read_bytes()) == original:
        lines = (CACHE / "base" / PATCH).read_bytes().splitlines(keepends=True)
        replacement, = [line[1:] for line in lines if line.startswith(b"+!function")]
        if blob(replacement) != patched:
            raise ValueError("Unexpected patch output")
        plugin.write_bytes(replacement)
    if blob(plugin.read_bytes()) != patched:
        raise ValueError("Unexpected Day.js version or patch")


if __name__ == "__main__":
    prepare()
