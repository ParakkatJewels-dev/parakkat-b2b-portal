const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Numbers as the ZIP format stores them: [value, bytes], lowest byte first. */
const fields = (...list: [value: number, size: 2 | 4][]) => Uint8Array.from(list.flatMap(([value, size]) => Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 0xff)));

const UTF8_NAMES = 0x0800;
/** 1 January 1980, the first date that ZIP knows. */
const DATE = 0x0021;

/** One ZIP file with the given files in it. They are not compressed: photos and videos already are. */
export async function zip(files: { name: string; data: Blob }[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  const directory: BlobPart[] = [];
  let offset = 0;
  let directorySize = 0;
  for (const { name, data } of files) {
    const bytes = new Uint8Array(await data.arrayBuffer());
    const nameBytes = new TextEncoder().encode(name);
    // Version, flags, method (stored), time, date, checksum, both sizes, name length, extra length.
    const about: [number, 2 | 4][] = [[20, 2], [UTF8_NAMES, 2], [0, 2], [0, 2], [DATE, 2], [crc32(bytes), 4], [bytes.length, 4], [bytes.length, 4], [nameBytes.length, 2], [0, 2]];
    const header = fields([0x04034b50, 4], ...about);
    // Comment length, disk, attributes inside and outside, and where the file starts.
    const entry = fields([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]);
    parts.push(header, nameBytes, bytes);
    directory.push(entry, nameBytes);
    offset += header.length + nameBytes.length + bytes.length;
    directorySize += entry.length + nameBytes.length;
  }
  const end = fields([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [directorySize, 4], [offset, 4], [0, 2]);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}
