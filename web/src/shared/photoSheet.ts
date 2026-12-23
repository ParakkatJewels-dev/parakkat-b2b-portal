const WIDTH = 1400;
const GAP = 12;
const SHAPE = 3 / 2; // width ÷ height of each photo

/** Where each of `count` photos goes: two in a row, and the first on a row of its own when the number is odd. */
export function sheetLayout(count: number): { height: number; boxes: { x: number; y: number; w: number; h: number }[] } {
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  const half = (WIDTH - GAP) / 2;
  let y = 0;
  for (let i = 0; i < count; ) {
    const perRow = count === 1 || (i === 0 && count % 2 === 1) ? 1 : 2;
    const w = perRow === 1 ? WIDTH : half;
    const h = Math.round(w / SHAPE);
    for (let k = 0; k < perRow; k++) boxes.push({ x: k * (w + GAP), y, w, h });
    i += perRow;
    y += h + GAP;
  }
  return { height: Math.max(0, y - GAP), boxes };
}

/** All the photos on one picture. A browser can copy one picture at a time, and only as PNG. */
export async function photoSheet(urls: string[]): Promise<Blob> {
  const photos = await Promise.all(
    urls.map(async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Photo not loaded: ${res.status}`);
      return createImageBitmap(await res.blob());
    }),
  );
  const { height, boxes } = sheetLayout(photos.length);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.imageSmoothingQuality = 'high';
  photos.forEach((photo, i) => {
    const { x, y, w, h } = boxes[i];
    // Fills the box from the middle of the photo.
    const scale = Math.max(w / photo.width, h / photo.height);
    const [sw, sh] = [w / scale, h / scale];
    ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, x, y, w, h);
    photo.close();
  });
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Picture not made'))), 'image/png'));
}
