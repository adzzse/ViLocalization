import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolvePython } from '../python-runtime.mjs';

const bridge = fileURLToPath(new URL('./unity_textasset.py', import.meta.url));

export function accepts(relative) {
  return typeof relative === 'string' && relative.toLowerCase().endsWith('.assets') &&
    !/[\\:\x00-\x1f]/.test(relative) && relative.split('/').every(part => part && part !== '.' && part !== '..');
}

function run(relative, bytes, request) {
  if (!accepts(relative)) throw new Error(`${relative}: Unity requires a game-relative .assets file.`);
  const header = Buffer.from(JSON.stringify(request) + '\n');
  const python = resolvePython(process.env.VILOC_UNITY_PYTHON);
  const result = spawnSync(python, ['-I', '-B', '-X', 'utf8', bridge], {
    input: Buffer.concat([header, bytes]),
    maxBuffer: 8 * 1024 * 1024 + 6 * bytes.length + 3 * header.length,
    windowsHide: true,
  });
  if (result.error?.code === 'ENOENT') {
    throw new Error(`${relative}: Python was unavailable. Set VILOC_UNITY_PYTHON to a Python executable with UnityPy installed.`);
  }
  if (result.error) throw new Error(`${relative}: Unity helper failed: ${result.error.message}`);
  if (result.status !== 0) {
    const detail = result.stderr.toString('utf8').trim() || result.signal || `exit ${result.status}`;
    throw new Error(`${relative}: ${detail}`);
  }
  return result.stdout;
}

export function list(relative, bytes) {
  return JSON.parse(run(relative, bytes, { operation: 'list' }));
}

export function read(relative, bytes, config) {
  const { pathId, keys } = config || {};
  if (typeof pathId !== 'string' || !/^-?[1-9]\d{0,18}$/.test(pathId) ||
      BigInt(pathId) < -(1n << 63n) || BigInt(pathId) >= (1n << 63n)) {
    throw new Error(`${relative}: Unity pathId must be a nonzero signed 64-bit decimal string.`);
  }
  if (!Array.isArray(keys) || !keys.length || new Set(keys).size !== keys.length ||
      keys.some(key => typeof key !== 'string' || !key.isWellFormed())) {
    throw new Error(`${relative}: Unity keys must be a nonempty array of distinct JSON key strings.`);
  }
  const { name, values } = JSON.parse(run(relative, bytes, { operation: 'read', pathId, keys }));
  const fields = new Map();
  const rows = keys.map((field, order) => {
    const key = JSON.stringify([pathId, 'm_Script', field]);
    const value = values[order];
    fields.set(key, { field, value });
    return { key, en: value, current: value, kind: 'text', scene: name, order };
  });
  return {
    rows,
    render(translations) {
      const edits = [];
      for (const [key, translation] of translations) {
        const entry = fields.get(key);
        if (!entry || typeof translation !== 'string' || !translation.isWellFormed()) {
          throw new Error(`${relative}: Invalid Unity translation for ${key}.`);
        }
        if (translation !== entry.value) edits.push([entry.field, translation]);
      }
      return edits.length ? run(relative, bytes, { operation: 'render', pathId, edits }) : bytes;
    },
  };
}
