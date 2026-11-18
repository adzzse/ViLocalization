"""Package a build's allowlisted payload and verify the reopened ZIP."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import sys
import zipfile


def stream_hash(source, target=None):
    digest = hashlib.sha256()
    while chunk := source.read(1024 * 1024):
        digest.update(chunk)
        if target is not None:
            target.write(chunk)
    return digest.hexdigest()


def pack(directory):
    root = Path(directory).resolve()
    manifest = json.loads((root / 'patch-manifest.json').read_text(encoding='utf-8'))
    payload = {name: item['sha256'] for name, item in manifest['files'].items()}
    reserved = {'patch-manifest.json', 'install.txt', 'patch.zip'}
    seen = set(reserved)
    for name in payload:
        relative = PurePosixPath(name)
        if (name.casefold() in seen or relative.is_absolute() or relative.as_posix() != name
                or any(part in ('.', '..') or part.endswith(('.', ' ')) or re.search(r'[<>:"\\|?*\x00-\x1f]', part)
                       or re.match(r'^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)', part, re.I)
                       for part in relative.parts)):
            raise ValueError('Unsafe patch path: ' + name)
        seen.add(name.casefold())
    for name in ('patch-manifest.json', 'INSTALL.txt'):
        payload[name] = None
    output = root / 'patch.zip'
    with zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_DEFLATED) as archive:
        for name, expected in sorted(payload.items()):
            file = (root / name).resolve(strict=True)
            if not file.is_relative_to(root):
                raise ValueError('Patch path escapes build: ' + name)
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            info.file_size = file.stat().st_size
            with file.open('rb') as source, archive.open(info, 'w') as target:
                digest = stream_hash(source, target)
            if expected is not None and digest != expected:
                raise ValueError('Patch payload hash changed: ' + name)
            payload[name] = digest
    with zipfile.ZipFile(output) as archive:
        if archive.namelist() != sorted(payload):
            raise ValueError('Archive member list differs from allowlist')
        for name, expected in payload.items():
            with archive.open(name) as source:
                if stream_hash(source) != expected:
                    raise ValueError('Archive payload differs: ' + name)
    return output


if __name__ == '__main__':
    print(pack(sys.argv[1]))
