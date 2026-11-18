"""Offline TextAsset bridge. Stdin is one JSON request line followed by the asset."""

import hashlib
import json
import re
import sys


MEMBER = re.compile(r'("(?:\\.|[^"\\])*")([ \t\r\n]*:[ \t\r\n]*)("(?:\\.|[^"\\])*")')


def load_asset(data):
    from UnityPy.files import SerializedFile
    from UnityPy.helpers import TypeTreeHelper
    from UnityPy.streams import EndianBinaryReader

    version = int.from_bytes(data[8:12], "big")
    header_size = 48 if version == 22 else 20
    if not 17 <= version <= 22 or len(data) < header_size:
        raise ValueError("Only standalone Unity .assets with serialized format versions 17–22 are supported.")
    TypeTreeHelper.read_typetree_boost = None
    asset = SerializedFile(EndianBinaryReader(data))
    header = asset.header
    metadata_end = header_size + header.metadata_size
    if asset.assetbundle is not None:
        raise ValueError("Unity AssetBundle objects are outside the standalone .assets scope.")
    if (header.file_size != len(data) or asset.reader.Position != metadata_end or
            not metadata_end <= header.data_offset <= len(data)):
        raise ValueError("Invalid Unity serialized file bounds.")
    end = metadata_end
    for obj in sorted(asset.objects.values(), key=lambda obj: (obj.byte_start, obj.byte_size)):
        if obj.byte_start < max(end, header.data_offset) or obj.byte_start + obj.byte_size > len(data):
            raise ValueError("Invalid or overlapping Unity object bounds.")
        if data[end:obj.byte_start].strip(b"\0"):
            raise ValueError("Unsupported Unity data outside serialized objects.")
        end = obj.byte_start + obj.byte_size
    if data[end:].strip(b"\0"):
        raise ValueError("Unsupported Unity data outside serialized objects.")
    return asset


def unique_members(pairs):
    table = {}
    for key, value in pairs:
        if key in table:
            raise ValueError("Duplicate TextAsset JSON keys would lose data.")
        table[key] = value
    return table


def read_textasset(obj):
    if obj is None or obj.type.name != "TextAsset":
        raise ValueError("Selected Unity path ID must identify a TextAsset.")
    fields = obj.parse_as_dict()
    script = fields.get("m_Script")
    name = fields.get("m_Name")
    if not isinstance(script, str) or not isinstance(name, str):
        raise ValueError("Unsupported Unity TextAsset fields.")
    name.encode("utf-8")
    script.encode("utf-8")
    table = json.loads(script, object_pairs_hook=unique_members)
    if not isinstance(table, dict) or any(not isinstance(value, str) for value in table.values()):
        raise ValueError("Unity TextAsset m_Script must contain a flat JSON object of strings.")
    for key, value in table.items():
        key.encode("utf-8")
        value.encode("utf-8")
    return fields, table


def list_textassets(asset):
    from UnityPy.exceptions import TypeTreeError

    entries = []
    for path_id, obj in asset.objects.items():
        if not path_id or obj.type.name != "TextAsset":
            continue
        try:
            fields, table = read_textasset(obj)
        except (TypeTreeError, ValueError, RecursionError):
            continue
        if table:
            entries.append({"pathId": str(path_id), "name": fields["m_Name"], "keys": list(table)})
    return entries


def render_asset(asset, obj, fields, table, edits):
    original = obj.get_raw_data()
    original_digest = hashlib.sha256(asset.save()).digest()

    def replace(match):
        key = json.loads(match[1])
        if key not in edits:
            return match[0]
        return match[1] + match[2] + json.dumps(edits[key], ensure_ascii=False)

    expected = {**table, **edits}
    fields["m_Script"] = MEMBER.sub(replace, fields["m_Script"])
    obj.patch(fields)
    data = asset.save()

    checked = load_asset(data)
    checked_obj = checked.objects.get(obj.path_id)
    actual_fields, actual_table = read_textasset(checked_obj)
    if actual_fields != fields or actual_table != expected:
        raise ValueError("Rendered Unity TextAsset failed read-back verification.")

    # With the one edited object restored, every other serialized object and metadata must match.
    checked_obj.set_raw_data(original)
    if (checked.header.metadata_size != asset.header.metadata_size or
            hashlib.sha256(checked.save()).digest() != original_digest):
        raise ValueError("Unity metadata or an unselected serialized object changed during render.")
    return data


def main():
    import UnityPy

    if UnityPy.__version__ != "1.25.4":
        raise ImportError("Unity adapter requires UnityPy 1.25.4.")
    request = json.loads(sys.stdin.buffer.readline())
    asset = load_asset(sys.stdin.buffer.read())
    operation = request["operation"]
    if operation == "list":
        output = list_textassets(asset)
    elif operation in ("read", "render"):
        obj = asset.objects.get(int(request["pathId"]))
        fields, table = read_textasset(obj)
        if obj.patch(fields) != obj.get_raw_data():
            raise ValueError("Unity TextAsset has no byte-exact round trip without edits.")
        edits = dict(request.get("edits", []))
        keys = request.get("keys", edits)
        for key in keys:
            if key not in table:
                raise ValueError(f"Selected Unity TextAsset key is missing: {key!r}.")
        if operation == "render":
            sys.stdout.buffer.write(render_asset(asset, obj, fields, table, edits))
            return
        output = {"name": fields["m_Name"], "values": [table[key] for key in keys]}
    else:
        raise ValueError("Unsupported Unity helper operation.")
    sys.stdout.buffer.write(json.dumps(output).encode("ascii"))


if __name__ == "__main__":
    try:
        main()
    except ImportError as error:
        sys.exit(f"{error} Install the optional dependency with python -m pip install -r scripts/engines/requirements-unity.txt.")
    except Exception as error:
        sys.exit(str(error))
