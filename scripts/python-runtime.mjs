import { spawnSync } from 'node:child_process';

let cachedDefault;

function probePython(candidate) {
  const result = spawnSync(candidate, ['-c', 'import sys; print(sys.executable)'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 5000,
  });
  return !result.error && result.status === 0;
}

export function resolvePython(preferred) {
  if (preferred) return preferred;
  if (process.env.VILOC_PYTHON) return process.env.VILOC_PYTHON;
  if (cachedDefault) return cachedDefault;
  const candidates = process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python'];
  for (const candidate of candidates) {
    if (probePython(candidate)) {
      cachedDefault = candidate;
      return cachedDefault;
    }
  }
  return candidates[0];
}
