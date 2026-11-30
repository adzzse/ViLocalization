"""Generate a small RPC2 fixture, loose or in a standard RPA-3 archive."""

from pathlib import Path
import pickle
import struct
import sys
import types
import zlib


renpy = sys.modules["renpy"] = types.ModuleType("renpy")
renpy.ast = sys.modules["renpy.ast"] = types.ModuleType("renpy.ast")
renpy.ast.TranslateSay = type("TranslateSay", (), {"__module__": "renpy.ast"})
say = renpy.ast.TranslateSay()
say.__dict__.update(what="Welcome [name]!", who="e", identifier="start_compiled",
                    explicit_identifier=False, linenumber=1, filename="game/script.rpy")
slot = zlib.compress(pickle.dumps(({}, [say]), protocol=4))
compiled = b"RENPY RPC2" + struct.pack("<6I", 2, 34, len(slot), 0, 0, 0) + slot + bytes(16)
root, mode = Path(sys.argv[1]), sys.argv[2]
if mode == "archive":
    key = 0x12345678
    header = f"RPA-3.0 {34 + len(compiled):016x} {key:08x}\n".encode("ascii")
    index = {"script.rpyc": [(len(header) ^ key, len(compiled) ^ key, b"")]}
    (root / "game/archive.rpa").write_bytes(header + compiled + zlib.compress(pickle.dumps(index, protocol=2)))
else:
    (root / "game/script.rpyc").write_bytes(compiled)
