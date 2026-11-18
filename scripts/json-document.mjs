export const decode = bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);

export function jsonDocument(bytes) {
  const text = decode(bytes);
  const body = text.replace(/^\uFEFF/, '');
  return parseDocument(text, body, text.length - body.length);
}

export function parseDocument(text, body, offset) {
  const value = JSON.parse(body);
  const tokens = [...body.matchAll(/"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:]+/g)];
  const slots = new Map();
  let cursor = 0;
  function walk(location) {
    const token = tokens[cursor++];
    if (token[0] === '{') {
      const keys = new Set();
      while (tokens[cursor][0] !== '}') {
        const key = JSON.parse(tokens[cursor++][0]);
        if (keys.has(key)) throw new Error('Duplicate JSON key: ' + key);
        keys.add(key);
        cursor++; // colon, already validated by JSON.parse
        walk([...location, key]);
        if (tokens[cursor][0] === ',') cursor++;
      }
      cursor++;
    } else if (token[0] === '[') {
      let index = 0;
      while (tokens[cursor][0] !== ']') {
        walk([...location, index++]);
        if (tokens[cursor][0] === ',') cursor++;
      }
      cursor++;
    } else if (token[0].startsWith('"')) {
      slots.set(JSON.stringify(location), { start: offset + token.index, end: offset + token.index + token[0].length,
        text: JSON.parse(token[0]), quoted: true });
    }
  }
  walk([]);
  return { text, value, slots };
}
