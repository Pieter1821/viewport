/** A zip of text files, stored without compression: enough to hand over a website of several pages. */

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (data: Uint8Array) => (data.reduce((c, byte) => CRC[(c ^ byte) & 0xff]! ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** A record: its signature, then 2 or 4 byte numbers, as the zip format lays them out. */
function record(signature: number, fields: [size: 2 | 4, value: number][], name?: Uint8Array) {
  const bytes = new Uint8Array(4 + fields.reduce((n, [size]) => n + size, 0) + (name?.length ?? 0));
  const view = new DataView(bytes.buffer);
  view.setUint32(0, signature, true);
  let at = 4;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  if (name) bytes.set(name, at);
  return bytes;
}

/** 1980-01-01, the earliest date the format can say; the flag says names are UTF-8. */
const DATE = 33;
const UTF8 = 0x800;

export function zip(files: { name: string; text: string }[]): Blob {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.text);
    const shared: [2 | 4, number][] = [[2, 20], [2, UTF8], [2, 0], [2, 0], [2, DATE], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    const header = record(0x04034b50, shared, name);
    index.push(record(0x02014b50, [[2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]], name));
    parts.push(header, data);
    offset += header.length + data.length;
  }
  const size = index.reduce((n, r) => n + r.length, 0);
  const end = record(0x06054b50, [[2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
  return new Blob([...parts, ...index, end] as BlobPart[], { type: "application/zip" });
}
