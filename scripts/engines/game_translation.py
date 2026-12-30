"""Bridge the pinned Game-translation-skill tool to ViLocalization patches."""

import ast
from contextlib import nullcontext
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from unittest.mock import patch


REVISION = "b44bcc51952eef1875f8b7afefe2df9189cf753b"
CHECKOUT = Path(__file__).resolve().parents[2] / "tools/game-translation-skill"
INDEX_FILES = ("project.json", "entries.json", "tasks.jsonl")
RENPY_OVERLAY = "game/tl/vi/game_translation.rpy"


def load_tool():
    root = Path(os.environ.get("VILOC_GAME_TRANSLATION_ROOT") or CHECKOUT).resolve()
    if not (root / "game_translation/__init__.py").is_file():
        raise ValueError("Missing Game-translation-skill checkout. See docs/tools.md.")
    git = ["git", "-C", str(root)]
    options = {"check": True, "capture_output": True, "text": True}
    revision = subprocess.run([*git, "rev-parse", "HEAD"], **options).stdout.strip()
    changes = subprocess.run([*git, "status", "--porcelain", "--untracked-files=no"], **options).stdout
    if revision != REVISION or changes:
        raise ValueError(f"Use a clean Game-translation-skill checkout at {REVISION}.")
    sys.path.insert(0, str(root))


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def choose_vi(existing):
    if "vi" in {language.casefold() for language in existing}:
        raise ValueError("The game already has a vi locale. Stage its native templates and use the renpy adapter.")
    return "vi"


def empty_bytes():
    return b""


def kind_of(text_type):
    if text_type in ("dialogue", "narration"):
        return "dlg"
    return "choice" if text_type == "choice" else "text"


def extract(adapter, game, stage, existing):
    from game_translation import detect, prepare
    from game_translation.build import _verify
    from game_translation.engines.renpy import renpy_backend, renpy_translation
    from game_translation.project import load_project
    from game_translation.storage import file_hash

    index = stage / "index"
    family = "unity" if adapter == "unity-game" else "renpy"
    engine = detect(game)
    if engine["family"] != family:
        raise ValueError(f"Expected a {family} game: {game}")
    if family == "renpy" and Path(engine["data_dir"]).resolve() != game / "game":
        raise ValueError("Pass the Ren'Py root containing game/, not the game/ directory itself.")
    selection = read_json(existing / "unity-candidates.json") if family == "unity" else None
    if family == "unity" and not isinstance(selection, dict):
        raise ValueError("unity-candidates.json must contain a reviewed Unity candidate report.")

    # SDK generation can run game initialization. Require an explicit ViLocal
    # setting before forwarding it to the backend.
    os.environ.pop("GAME_TRANSLATION_RENPY_SDK", None)
    if family == "renpy" and (sdk := os.environ.get("VILOC_RENPY_SDK")):
        os.environ["GAME_TRANSLATION_RENPY_SDK"] = sdk
    class ArchiveIndexReader(renpy_backend._IndexReader):
        def find_class(self, module, name):
            # Protocol 2 can represent an empty prefix via a zero-argument
            # bytes reducer. Keep the upstream restriction on all other globals.
            if module in ("__builtin__", "builtins") and name == "bytes":
                return empty_bytes
            return super().find_class(module, name)

    # The pinned backend uses one locale for IDs, paths and generated resources.
    language = patch.object(renpy_translation, "_choose_language", choose_vi) if family == "renpy" else nullcontext()
    try:
        with language, patch.object(renpy_backend, "_IndexReader", ArchiveIndexReader):
            prepare(game, index, candidate_selection=selection)
    except ValueError as error:
        diagnostics = index / "prepare_diagnostics.json"
        if diagnostics.is_file():
            warnings = read_json(diagnostics).get("warnings", [])
            raise ValueError(f"{error}: {warnings[:5]}") from error
        raise
    manifest, entries, tasks = load_project(index)
    resources = Path(manifest["resource_root"]).resolve()
    baseline = _verify(resources, manifest, entries, tasks, {}, index)
    if not baseline["indexed_values_match"]:
        raise ValueError(f"Source text readback failed: {baseline['missing'][:1] or baseline['mismatches'][:1]}")

    stored = stage / "snapshot/index"
    stored.mkdir(parents=True)
    for file in index.iterdir():
        if file.is_file():
            shutil.copy2(file, stored / file.name)
    if family == "renpy":
        if not resources.is_relative_to(index):
            raise ValueError("Ren'Py overlay source escaped the preparation directory.")
        shutil.copytree(resources, stored / "resources")

    with (stage / "corpus.jsonl").open("x", encoding="utf-8", newline="\n") as output:
        for entry, task in zip(entries, tasks):
            row = {"id": task["id"], "key": json.dumps(entry["path"], ensure_ascii=False),
                   "file": entry["file"], "kind": kind_of(task["type"]), "en": task["text"], "vi": "",
                   "scene": entry.get("scene", entry["file"]), "order": task["order"], "speaker": task["speaker"],
                   "format": entry["format"], "context": task["structure"]}
            if "asset" in entry:
                row["asset"] = entry["asset"]
            if entry.get("scene_title"):
                row["scene_title"] = entry["scene_title"]
            output.write(json.dumps(row, ensure_ascii=False) + "\n")
    return {"resources": "resources" if family == "renpy" else None,
            "hashes": {name: file_hash(stored / name) for name in INDEX_FILES},
            "entries": len(entries), "warnings": manifest["warnings"][:10]}


def renpy_inputs(game, info):
    from game_translation.engines.renpy.renpy_resources import _archives, _load_options, _script_files

    data = Path(info["data_dir"])
    loose = list(_script_files(data))
    options, _ = _load_options(loose)
    runtime = Path(info["runtime_dir"])
    runtime_files = [file for name in ("__init__.py", "script.py")
                     if (file := runtime / name).is_file() and file.is_relative_to(game)]
    return {file.relative_to(game).as_posix() for file in [*loose, *_archives(data, options), *runtime_files]}


def source_compatibility(manifest, game):
    from game_translation.storage import file_hash, safe_join

    info = manifest["engine"]
    if info["family"] == "renpy":
        sources = manifest["input_hashes"]
        if sources.keys() != renpy_inputs(game, info):
            raise ValueError("Ren'Py script or archive inventory changed. Re-extract from this version of the game.")
    else:
        sources = manifest["source_hashes"]
    for name, expected in sources.items():
        if file_hash(safe_join(game, name)) != expected:
            raise ValueError(f"Original game source changed: {name}")
    return dict(sources)


def renpy_string_pairs(source):
    from game_translation.formats.renpy import TRANSLATE, statements

    strings_indent = None
    old = None
    for statement in statements(source):
        code = statement.code.strip()
        if not code:
            continue
        if strings_indent is not None and statement.indent <= strings_indent:
            if old is not None:
                raise ValueError("Ren'Py old string is missing its new value.")
            strings_indent = None
        if strings_indent is None:
            header = TRANSLATE.fullmatch(code)
            if header and header.group(2) == "strings":
                strings_indent = statement.indent
            continue
        if len(statement.literals) != 1:
            raise ValueError("Expected a single Ren'Py translation string literal.")
        literal, = statement.literals
        if code.startswith("old ") and old is None:
            old = literal
        elif code.startswith("new ") and old is not None:
            yield old, literal
            old = None
        else:
            raise ValueError("Expected a Ren'Py old/new string pair.")
    if old is not None:
        raise ValueError("Ren'Py old string is missing its new value.")


def write_renpy_string_literals(path, entries, translations):
    from game_translation.storage import read_file, write_file

    source = read_file(path)
    expected = {entry["path"][2]: translations[entry["task_id"]]
                for entry in entries if entry["path"][0] == "string"}
    pairs = list(renpy_string_pairs(source))
    if len(pairs) != len(expected) or {old.value(): new.value() for old, new in pairs} != expected:
        raise ValueError("Ren'Py translation string pairs do not match the source index and translations.")

    # The upstream overlay uses the say lexer for its generated literals.
    # Ren'Py evaluates old/new with Python, including for the lookup keys.
    pieces, cursor = [], 0
    for old, new in pairs:
        key = old.value()
        for literal, value in ((old, key), (new, expected[key])):
            pieces.extend((source[cursor:literal.start], json.dumps(value, ensure_ascii=False)))
            cursor = literal.end
    pieces.append(source[cursor:])
    if pairs:
        write_file(path, "".join(pieces))
        actual = {ast.literal_eval(old.token): ast.literal_eval(new.token)
                  for old, new in renpy_string_pairs(read_file(path))}
        if actual != expected:
            raise ValueError("Ren'Py Python string literal readback failed.")


def build(snapshot, staging, work, translations):
    from game_translation import build as build_copy
    from game_translation.project import load_project
    from game_translation.storage import file_hash, safe_join, save_tasks, write_json
    from game_translation.text import validate_translation

    spec = read_json(snapshot / "manifest.json")
    index = snapshot / "index"
    for name in INDEX_FILES:
        if file_hash(index / name) != spec["hashes"][name]:
            raise ValueError(f"Game-translation-skill source index changed: {name}")
    manifest, entries, tasks = load_project(index)
    game = Path(manifest["game_dir"]).resolve(strict=True)
    renpy = spec["adapter"] == "renpy-game"
    if renpy and any(child.name.casefold() == "vi" for child in (game / "game/tl").glob("*")):
        raise ValueError("The game already has a vi locale. Use the renpy template adapter.")
    if set(translations) != {task["id"] for task in tasks}:
        raise ValueError("Translations do not match the selected upstream task IDs.")
    for task in tasks:
        text = translations[task["id"]]
        failure = validate_translation(task, text)
        if failure:
            raise ValueError(f"{task['id']}: {failure}")
        task.update(status="PROCESSED", translation=text)

    compatibility = source_compatibility(manifest, game)
    temporary = staging / "index"
    temporary.mkdir()
    if renpy:
        resources = temporary / "resources"
        shutil.copytree(safe_join(index, spec["resources"]), resources)
        manifest["resource_root"] = str(resources)
    write_json(temporary / "project.json", manifest)
    write_json(temporary / "entries.json", entries)
    save_tasks(temporary / "tasks.jsonl", tasks)
    plan_file = work / "unity-font-plan.json"
    font_plan = read_json(plan_file) if not renpy and plan_file.is_file() else None
    output = staging / "engine-output"
    try:
        report = build_copy(temporary, output, font_plan=font_plan)
    except (OSError, ValueError, RuntimeError, ImportError) as error:
        details = getattr(error, "build_report", {})
        verification = details.get("verification") or {}
        issue = (details.get("load_checks") or {}).get("issues") or verification.get("missing") or verification.get("mismatches")
        if issue:
            raise ValueError(f"{error}: {issue[:3]}") from error
        raise
    source_compatibility(manifest, game)
    if renpy:
        write_renpy_string_literals(safe_join(output, RENPY_OVERLAY), entries, translations)
        return {"files": [RENPY_OVERLAY], "compatibility": compatibility}

    # Upstream serializers may change bytes even when a selected value is
    # unchanged. Bundle bytes must match the CRC of the staged catalog.
    files = {entry["file"] for entry in entries}
    files.update(report["fonts"].get("changed_files", ()))
    checks = report.get("load_checks") or {}
    files.update(checks.get("updated_files", ()))
    for catalog in checks.get("catalog_plan", ()):
        compatibility[catalog["file"]] = catalog["source_hash"]
        if catalog["hash_file"]:
            compatibility[catalog["hash_file"]] = catalog["hash_source"]
    changed = []
    for name in sorted(files):
        original = safe_join(game, name)
        source_hash = file_hash(original)
        if compatibility.setdefault(name, source_hash) != source_hash:
            raise ValueError(f"Original game source changed: {name}")
        if file_hash(safe_join(output, name)) != source_hash:
            changed.append(name)
    return {"files": changed, "compatibility": compatibility}


def main():
    operation, *args = sys.argv[1:]
    load_tool()
    if operation == "extract":
        adapter, game, stage, work = args
        result = extract(adapter, Path(game).resolve(strict=True), Path(stage).resolve(), Path(work).resolve())
    elif operation == "build":
        result = build(*(Path(arg).resolve() for arg in args), json.load(sys.stdin))
    else:
        raise ValueError(f"Unknown bridge operation: {operation}")
    print(json.dumps(result, ensure_ascii=True))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, ImportError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
