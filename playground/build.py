"""Build the static playground from verified public release files."""

from pathlib import Path
import shutil, zipfile, hashlib, urllib.request, json, os

root = Path(__file__).resolve().parent
os.chdir(root)
cache = root / ".cache"
cache.mkdir(exist_ok=True)
out = root / "dist"


def wheel(url, digest):
    path = cache / url.split("/")[-1]
    if not path.exists():
        with urllib.request.urlopen(url, timeout=45) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("Unexpected download for " + path.name)
        path.write_bytes(data)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("Check cached file " + path.name)
    return zipfile.ZipFile(path)


bs = wheel(
    "https://github.com/mailaustin37/bookingspec/releases/download/v0.1.0.dev1/bookingspec-0.1.0.dev1-py3-none-any.whl",
    "dc8bcd28b668f59962998ba0fc666174f366b1f85e6d8db76f7007d4baffbbec",
)
tz = wheel(
    "https://files.pythonhosted.org/packages/0a/66/9a06c2227fedfd4919f0eaaa8b94377d9730882a7e4f95823c9a331ab5e1/tzdata-2026.6-py2.py3-none-any.whl",
    "0a10eec6e13ef16b627fabed9a5f2ba61a62b1c67f327305f4e7e412a70b4aec",
)
examples = json.loads(Path("inputs/recordings.json").read_text())
assert len(examples) == 12
assert examples["baseline/2026-03-08/13:00"] == json.loads(
    bs.read("bookingspec/samples/new-york.json")
)
if out.exists():
    shutil.rmtree(out)
for name in ("runtime", "fonts", "licenses"):
    (out / name).mkdir(parents=True, exist_ok=True)
for name in ("index.html", "pyodide.txt", "python.txt", "emscripten.txt"):
    shutil.copyfile(Path("notices", name), out / "licenses" / name)
for name in (
    "pyodide.mjs",
    "pyodide.asm.mjs",
    "pyodide.asm.wasm",
    "pyodide-lock.json",
    "python_stdlib.zip",
):
    shutil.copyfile(Path("node_modules/pyodide", name), out / "runtime" / name)
for prefix, name, weight in (
    ("-variable", "schibsted-grotesk", "wght"),
    ("", "ibm-plex-mono", "500"),
):
    folder = Path("node_modules/@fontsource" + prefix, name)
    shutil.copyfile(
        folder / "files" / f"{name}-latin-{weight}-normal.woff2",
        out / "fonts" / (name + ".woff2"),
    )
    shutil.copyfile(folder / "LICENSE", out / "licenses" / (name + ".txt"))
for z, label in ((bs, "bookingspec"), (tz, "tzdata")):
    for name in z.namelist():
        if ".dist-info/licenses/" in name:
            (
                out / "licenses" / (label + "-" + name.split("/")[-1] + ".txt")
            ).write_bytes(z.read(name))
with zipfile.ZipFile(out / "runtime" / "engine.zip", "w", zipfile.ZIP_DEFLATED) as pack:
    pack.write("src/date_list.py", "date_list.py")
    for name in ("__init__.py", "core.py", "__main__.py", "samples/new-york.json"):
        pack.writestr("bookingspec/" + name, bs.read("bookingspec/" + name))
    for f in tz.namelist():
        if f.startswith("tzdata/zoneinfo/") and tz.read(f).startswith(b"TZif"):
            pack.writestr("zones/" + f[len("tzdata/zoneinfo/") :], tz.read(f))
for file in (
    "index.html",
    "style.css",
    "app.mjs",
    "counts.mjs",
    "chatham.mjs",
    "node-cron.mjs",
    "agenda.mjs",
    "engine.mjs",
    "worker.mjs",
    "mark.svg",
    "matched.svg",
    "different.svg",
):
    shutil.copyfile(Path("src", file), out / file)
shutil.copyfile("inputs/recordings.json", out / "recordings.json")
shutil.copyfile("inputs/chatham.json", out / "chatham.json")
shutil.copyfile("inputs/node-cron.json", out / "node-cron.json")
shutil.copyfile("inputs/agenda.json", out / "agenda.json")
print("Built the BookingSpec playground with Cal.diy, APScheduler, node-cron and Agenda recordings.")
