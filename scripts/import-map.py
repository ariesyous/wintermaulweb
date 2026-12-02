"""Import the map geometry from unpacked Warcraft Maul Reimagined v4.3.2 files."""
import argparse
import json
import re
import struct
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path, help="Directory containing the extracted war3map files")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
source = args.directory
lua = (source / "war3map.lua").read_text(encoding="utf-8-sig")
slots = "red blue teal purple yellow orange green pink gray light-blue dark-green brown maroon".split()


def numbers(text):
    return [int(x) for x in re.findall(r"-?\d+", text)]


area_table = lua.split("____exports.PLAYER_AREAS = {", 1)[1].split("\n    }", 1)[0]
bounds = [numbers(s) for s in re.findall(r"Rectangle.new\(\{([^}]+)", area_table)]
assert len(bounds) == len(slots)
lanes = {slot: {"bounds": rect, "spawns": []} for slot, rect in zip(slots, bounds)}
ship_source = lua.split("function Ship.prototype.____constructor", 1)[1]
boarding = numbers(re.search(r"Rect\(([^)]+)", ship_source)[1])
ship_position = re.search(r'FourCC\("n05G"\),\s*([-\d.]+),\s*([-\d.]+)', lua)
nodes = [{"lane": "gray", "rect": boarding}]
setup = lua.split("function WorldMap.prototype.setupCheckpoint(self)", 1)[1].split("function WorldMap.prototype.setupMazes", 1)[0]
variables = {}
for section in re.split(r"(?=local \w+Spawns = PlayerSpawns.new)", setup)[1:]:
    slot = re.search(r"COLOUR\.(\w+)", section)[1].lower().replace("_", "-")
    for m in re.finditer(r"(\w+Spawns\.spawn(?:One|Two)) = CheckPoint\.new\(\s*Rect\(([^)]+)\)", section):
        variables[m[1]] = len(nodes)
        lanes[slot]["spawns"].append(len(nodes))
        nodes.append({"lane": slot, "rect": numbers(m[2])})
    for m in re.finditer(r"local (\w+Checkpoint) = (\w+Spawns\.spawn(?:One|Two))([\s\S]*?)(?=local \w+Checkpoint|self.playerSpawns)", section):
        last = variables[m[2]]
        for step in re.finditer(r"(CheckPoint|Teleporter)\.new\(\s*Rect\(([^)]+)\)", m[3]):
            nodes[last]["next"] = len(nodes)
            last = len(nodes)
            nodes.append({"lane": slot, "rect": numbers(step[2])})
            if step[1] == "Teleporter":
                nodes[last]["teleport"] = True
        variables[m[1]] = last
nodes[variables["GreysCheckpoint"]]["next"] = 0
for link in re.finditer(r"(\w+Checkpoint)\.next = (\w+(?:\.spawn(?:One|Two))?)(\.next)?\s*\n", setup):
    dest = variables[link[2]]
    nodes[variables[link[1]]]["next"] = nodes[dest]["next"] if link[3] else dest
for lane in lanes.values():
    for entrance in lane["spawns"]:
        # SpawnAction uses the primary chain for an unbound secondary entrance.
        nodes[entrance].setdefault("next", nodes[lane["spawns"][0]]["next"])
        seen = set()
        target = entrance
        while target:
            assert target not in seen
            seen.add(target)
            target = nodes[target]["next"]
assert sum(len(lane["spawns"]) for lane in lanes.values()) == 25

terrain = (source / "war3map.w3e").read_bytes()
assert terrain[:4] == b"W3E!"
offset = 13
for table in range(2):
    count, = struct.unpack_from("<I", terrain, offset)
    offset += 4 + count * 4
width, height, west, south = struct.unpack_from("<IIff", terrain, offset)
offset += 16
assert (width, height) == (97, 97) and len(terrain) == offset + width * height * 7
vertices = list(struct.iter_unpack("<HHBBB", terrain[offset:]))
alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_"


def rows(values, stride):
    return ["".join(values[i:i + stride]) for i in range(0, len(values), stride)]


wpm = (source / "war3map.wpm").read_bytes()
pw, ph = struct.unpack_from("<II", wpm, 8)
assert (pw, ph) == ((width - 1) * 4, (height - 1) * 4)
pathing = []
for y in range(0, ph, 2):
    for x in range(0, pw, 2):
        flags = 0
        for dy, dx in [(0, 0), (0, 1), (1, 0), (1, 1)]:
            flags |= wpm[16 + (y + dy) * pw + x + dx]
        pathing.append("#" if flags & 2 else "-" if flags & 8 else ".")

# Export the native placements used for rocks, portal effects, lamps and trees.
doo = (source / "war3map.doo").read_bytes()
count, = struct.unpack_from("<I", doo, 12)
props = []
for i in range(count):
    kind, _, x, y, z, angle, scale, _, _, _, _, _, item_sets, _ = struct.unpack_from("<4si7fBBiiI", doo, 16 + i * 50)
    assert item_sets == 0
    props.append([kind.decode(), round(x, 2), round(y, 2), round(angle, 3), round(scale, 3)])

data = {
    "version": "4.3.2",
    "archiveSha256": "71e93142515c288a19a8b99b0d388fa62dc654fe27ad97403dd179769e1f1b0d",
    "origin": [int(west), int(south)],
    "ship": list(map(float, ship_position.groups())),
    "lanes": lanes,
    "checkpoints": nodes,
    "pathing": rows(pathing, pw // 2),
    "groundTiles": rows([alphabet[v[2] & 15] for v in vertices], width),
    "cliffLevels": rows([alphabet[v[4] & 15] for v in vertices], width),
    "groundOffsets": rows([alphabet[v[0] - 8192] for v in vertices], width),
    "water": rows([("^" if v[1] & 0x3fff > 8192 else "~") if v[2] & 64 else "." for v in vertices], width),
    "props": props,
}
# One record per line keeps map changes reviewable, including the pathing rows.
lines = []
for key, value in data.items():
    if isinstance(value, list) and value and not isinstance(value[0], (float, int)):
        body = "[\n    " + ",\n    ".join(json.dumps(v, separators=(",", ":")) for v in value) + "\n  ]"
    elif key == "lanes":
        body = "{\n    " + ",\n    ".join(json.dumps(k) + ": " + json.dumps(v, separators=(",", ":")) for k, v in value.items()) + "\n  }"
    else:
        body = json.dumps(value)
    lines.append("  " + json.dumps(key) + ": " + body)
(root / "src/game/map-4.3.2.json").write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")
