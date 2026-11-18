// Synthetic Unity serialized file v22 with a stripped type tree and two TextAssets.
export const fixturePathId = '9007199254740993';
export const fixtureScript = '{\r\n  "menu\\u002estart" : "Start {player}",\r\n  "menu.exit": "Exit",\r\n  "internal.id" : "i\\/d\\u0021"\r\n}\r\n';
export const untouchedScript = '{ "menu.start": "Other menu", "internal.id": "keep\\u0021" }';

const align = (size, boundary) => Math.ceil(size / boundary) * boundary;

function stringField(value) {
  const bytes = Buffer.from(value);
  const field = Buffer.alloc(4 + align(bytes.length, 4));
  field.writeUInt32LE(bytes.length);
  bytes.copy(field, 4);
  return field;
}

export function makeUnityFixture(script = fixtureScript) {
  const textassets = [
    { id: BigInt(fixturePathId), raw: Buffer.concat([stringField('Main Menu'), stringField(script)]) },
    { id: 42n, raw: Buffer.concat([stringField('Other Menu'), stringField(untouchedScript)]) },
  ];
  const unityVersion = Buffer.from('2021.3.16f1\0');
  const headerSize = 48;
  const metadataPrefix = Buffer.alloc(4 + 1 + 4 + 23 + 4);
  metadataPrefix.writeInt32LE(19, 0); // Windows standalone build target.
  metadataPrefix.writeUInt32LE(1, 5); // One serialized type.
  metadataPrefix.writeInt32LE(49, 9); // TextAsset class ID.
  metadataPrefix.writeInt16LE(-1, 14); // No script type.
  metadataPrefix.writeUInt32LE(textassets.length, 32);
  const objectTableStart = align(headerSize + unityVersion.length + metadataPrefix.length, 4);
  const objectTable = Buffer.alloc(objectTableStart - headerSize - unityVersion.length - metadataPrefix.length + 24 * textassets.length);
  let tableOffset = objectTable.length - 24 * textassets.length;
  let objectOffset = 0;
  for (const { id, raw } of textassets) {
    objectTable.writeBigInt64LE(id, tableOffset);
    objectTable.writeBigInt64LE(BigInt(objectOffset), tableOffset + 8);
    objectTable.writeUInt32LE(raw.length, tableOffset + 16);
    tableOffset += 24;
    objectOffset += align(raw.length, 8);
  }
  // Zero script, external and reference counts, then empty user information.
  const metadata = Buffer.concat([unityVersion, metadataPrefix, objectTable, Buffer.alloc(13)]);
  const dataOffset = align(headerSize + metadata.length, 16);
  const result = Buffer.alloc(dataOffset + objectOffset);
  result.writeUInt32BE(22, 8);
  result.writeUInt32BE(metadata.length, 20);
  result.writeBigInt64BE(BigInt(result.length), 24);
  result.writeBigInt64BE(BigInt(dataOffset), 32);
  metadata.copy(result, headerSize);
  objectOffset = dataOffset;
  for (const { raw } of textassets) {
    raw.copy(result, objectOffset);
    objectOffset += align(raw.length, 8);
  }
  return result;
}
