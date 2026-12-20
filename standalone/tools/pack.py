"""Assemble an unsigned, reproducible TV widget. No certificates in CI."""
import hashlib
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
import zipfile

version = sys.argv[1]
widget = Path("dist/widget")
config = ET.parse(widget / "config.xml")
ns = {"w": "http://www.w3.org/ns/widgets", "t": "http://tizen.org/ns/widgets"}
assert config.getroot().get("version") == version
main = config.find("t:application", ns)
service = config.find("t:service", ns)
assert main.get("id") == main.get("package") + ".MiruroTV"
assert service.get("id") == main.get("package") + ".Companion"
for entry in ["w:content", "w:icon", "t:service/t:content"]:
    assert (widget / config.find(entry, ns).get("src")).is_file()
for name in ["mark.svg", "night.svg"]:
    ET.parse(widget / name)
outfile = Path("dist") / f"MiruroTV-{version}.wgt"
with zipfile.ZipFile(outfile, "w") as archive:
    for file in sorted(widget.rglob("*")):
        if file.is_file():
            item = zipfile.ZipInfo(file.relative_to(widget).as_posix(), (2026, 1, 1, 0, 0, 0))
            item.external_attr = 0o100644 << 16
            item.create_system = 3
            archive.writestr(item, file.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
with zipfile.ZipFile(outfile) as archive:
    assert archive.testzip() is None
    assert set(archive.namelist()) == {"config.xml", "index.html", "boot.js", "service/index.js", "service/engine.js",
                                      "icon.png", "night.svg", "mark.svg", "NOTICE.txt"}
print(hashlib.sha256(outfile.read_bytes()).hexdigest(), outfile)
