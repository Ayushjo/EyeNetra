"""Mark a GLB's lens materials as see-through (alphaMode BLEND).

Blender exported the scan lenses as OPAQUE; the try-on test
(src/lib/faceMesh.test.ts, "catalog lens roles") requires every
lensMaterialNames entry to be BLEND or transmissive. Rewrites only the JSON
chunk; the binary chunk is copied byte for byte.

Usage: python3 4_set_lens_blend.py file.glb [more.glb] [--names Lens]
"""
import json, struct, sys

args = sys.argv[1:]
names = {"Lens"}
if "--names" in args:
    i = args.index("--names"); names = set(args[i + 1].split(",")); args = args[:i] + args[i + 2:]
for path in args:
    b = open(path, "rb").read()
    magic, ver, _ = struct.unpack_from("<III", b, 0)
    assert magic == 0x46546C67, f"{path}: not a GLB"
    jlen, jtype = struct.unpack_from("<II", b, 12)
    assert jtype == 0x4E4F534A
    doc = json.loads(b[20:20 + jlen])
    rest = b[20 + jlen:]                      # BIN chunk (header + data), unchanged
    changed = 0
    for m in doc.get("materials", []):
        if m.get("name") in names and m.get("alphaMode") != "BLEND":
            m["alphaMode"] = "BLEND"; changed += 1
    j = json.dumps(doc, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)                 # JSON chunk pads with spaces
    out = struct.pack("<III", magic, ver, 12 + 8 + len(j) + len(rest)) + struct.pack("<II", len(j), 0x4E4F534A) + j + rest
    open(path, "wb").write(out)
    print(f"{path}: {changed} lens material(s) set to BLEND")
