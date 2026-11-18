import * as fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractEngineAssets, loadEngineManifest, rebuildEngineAssets } from './engine_assets.mjs';
import * as flatJson from './engines/flat-json.mjs';
import * as godot from './engines/godot.mjs';
import * as renpy from './engines/renpy.mjs';
import * as unity from './engines/unity.mjs';
import { publishPatch } from './patch.mjs';
import { extractRpgMaker, loadMv, rebuildMv, reviewMv } from './rpg_maker_mv.mjs';

function patchAdapter(id, { write, ...hooks }) {
  return {
    id, ...hooks,
    build(work, source, result) {
      return publishPatch(work, id, result.translations, (output, final) => write(work, source, result, output, final));
    }
  };
}

function assetAdapter(id, engine, instructions, validate) {
  return patchAdapter(id, {
    command: id,
    extract: (work, root) => extractEngineAssets(work, root, id, engine),
    load: (work, project, rows) => ({ engineManifest: loadEngineManifest(work, project, rows) }),
    reviewText(row, value) {
      if (!value.isWellFormed() || value.includes('\0')) return { errors: ['invalid engine text: unpaired surrogate or NUL'] };
      return { errors: validate?.(row, value) ?? [] };
    },
    write: (work, source, result, output) =>
      rebuildEngineAssets(work, { ...engine, instructions }, source.engineManifest, result.translations, result.corpus, output)
  });
}

function rpgMaker(edition) {
  return patchAdapter('rpg-maker-' + edition, {
    command: edition,
    extract: (work, root) => extractRpgMaker(work, root, edition),
    load(work, _project, rows) { loadMv(work, rows); },
    reviewText: reviewMv,
    write: (work, _source, { translations }, output) => rebuildMv(work, translations, output)
  });
}

function wolfCommand(args, input) {
  const script = fileURLToPath(new URL('./wolf_rpg.py', import.meta.url));
  const result = spawnSync('python', ['-X', 'utf8', script, ...args], { input, encoding: 'utf8', windowsHide: true,
    maxBuffer: 4 * 1024 * 1024 + 4 * Buffer.byteLength(input ?? '') });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'WOLF RPG command failed.');
  return JSON.parse(result.stdout);
}

const adapters = [
  { id: 'flat-json', load: flatJson.load, build: (work, source, { translations }) => flatJson.build(work, source, translations) },
  rpgMaker('mv'),
  rpgMaker('mz'),
  patchAdapter('wolf-rpg', {
    command: 'wolf-rpg',
    extract: (work, root) => wolfCommand(['extract', work, root]),
    reviewEdits(corpus, edits) {
      const pairs = corpus.filter(row => edits.has(row.id)).map(row => [row.id, row.en, edits.get(row.id)]);
      return pairs.length ? wolfCommand(['check-text'], JSON.stringify(pairs)) : [];
    },
    write: (work, _source, _result, output, final) => wolfCommand(['write-patch', work, output], final)
  }),
  assetAdapter('renpy', renpy, 'Copy changed game/tl/vi/ files into a compatible game copy. Back up any existing locale files and check that the game can select vi. Restore replaced files or remove added locale files to roll back.',
    (row, value) => renpy.validate(row.en, value)),
  assetAdapter('godot', godot, 'Match the source hashes in patch-manifest.json. Apply these resources to a source project copy and test or export it with the matching Godot version.', godot.validate),
  assetAdapter('unity', unity, 'Match the source hashes in patch-manifest.json and back up the affected assets outside the game. Copy the payload into a game copy, preserving its relative paths. Restore the backups to roll back.')
];

const byId = new Map(adapters.map(adapter => [adapter.id, adapter]));
const byCommand = new Map(adapters.filter(adapter => adapter.command).map(adapter => [adapter.command, adapter]));

export function projectAdapter(work, id) {
  if (id === null && fs.existsSync(path.join(work, 'original/wolf/manifest.json'))) return byId.get('wolf-rpg');
  return byId.get(id);
}

export function extractEngine(work, command, source) {
  const adapter = byCommand.get(command);
  if (!adapter) throw new Error('Unknown engine. Use ' + [...byCommand.keys()].join(', ') + '.');
  return adapter.extract(work, source);
}

export function inspectUnity(file) {
  return unity.list(path.basename(file), fs.readFileSync(file));
}
