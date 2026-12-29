import type { PixelCanvas } from './canvas.ts';

/** Turns a canvas into a PNG in which every pixel becomes a square of `zoom` by `zoom`. */
export async function encodePng(
  canvas: PixelCanvas,
  /** At most 16 colors, as #rrggbb. */
  palette: readonly string[],
  zoom: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const width = canvas.width * zoom;
  const height = canvas.height * zoom;
  // Two pixels fit in one byte. Each row starts with a byte that says it is not filtered.
  const rowBytes = 1 + Math.ceil(width / 2);
  const raw = new Uint8Array(rowBytes * height);
  for (let y = 0; y < canvas.height; y++) {
    const start = y * zoom * rowBytes;
    for (let x = 0; x < width; x++) {
      const color = canvas.pixels[y * canvas.width + Math.floor(x / zoom)] ?? 0;
      const at = start + 1 + (x >> 1);
      raw[at] = (raw[at] ?? 0) | (x % 2 === 0 ? color << 4 : color);
    }
    for (let copy = 1; copy < zoom; copy++) {
      raw.copyWithin(start + copy * rowBytes, start, start + rowBytes);
    }
  }

  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 4; // bits per pixel
  header[9] = 3; // colors come from a palette
  const colors = palette.flatMap((hex) =>
    [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)),
  );
  return join([
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk('IHDR', header),
    chunk('PLTE', Uint8Array.from(colors)),
    chunk('IDAT', await deflate(raw)),
    chunk('IEND', new Uint8Array()),
  ]);
}

async function deflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = join([new TextEncoder().encode(type), data]);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, data.length);
  const check = new Uint8Array(4);
  new DataView(check.buffer).setUint32(0, crc32(body));
  return join([length, body, check]);
}

function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
