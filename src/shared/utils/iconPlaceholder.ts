// Some favicon endpoints return a valid image of a blank folded sheet on a miss.
// Test the outline and fold together so simple monochrome logos still work.
const edge = 32;

export function isPlaceholderSample(pixels: Uint8ClampedArray): boolean {
  let left = edge, right = -1, top = edge, bottom = -1;
  let opaque = false;
  const dark = (i: number) => pixels[i + 3] >= 90 && Math.max(pixels[i], pixels[i+1], pixels[i+2]) < 145;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 24) continue;
    opaque = true;
    const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 22) return false;
    if (!dark(i)) continue;
    const x = (i / 4) % edge, y = Math.floor(i / (4 * edge));
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (!opaque) return true;
  const w = right - left + 1, h = bottom - top + 1;
  if (h < 16 || w / h < .6 || w / h > .88) return false;

  function coverage(x1: number, y1: number, x2: number, y2: number) {
    let count = 0, ink = 0;
    for (let y = Math.floor(y1*h); y < Math.ceil(y2*h); y++) {
      for (let x = Math.floor(x1*w); x < Math.ceil(x2*w); x++) {
        count++;
        if (dark(((top+y)*edge + left+x)*4)) ink++;
      }
    }
    return ink / count;
  }
  return coverage(.18, .45, .82, .85) < .035
      && coverage(0, .24, .14, .85) > .29 && coverage(.86, .44, 1, .85) > .29
      && coverage(.2, .87, .8, 1) > .23 && coverage(.2, 0, .48, .13) > .23
      && coverage(.86, 0, 1, .1) < .1 && coverage(.48, .1, .69, .3) > .18
      && coverage(.67, .24, .84, .41) > .18;
}

let context: CanvasRenderingContext2D | null = null;
export function isPlaceholderIcon(image: HTMLImageElement): boolean {
  if (typeof document === 'undefined') return false;
  try {
    // Cross-origin images without CORS cannot be sampled.
    if (/^https?:/i.test(image.src) && new URL(image.src).origin !== location.origin && !image.crossOrigin) return false;
    if (!context) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = edge;
      context = canvas.getContext('2d', {willReadFrequently: true});
      if (!context) return false;
    }
    context.clearRect(0, 0, edge, edge);
    context.drawImage(image, 0, 0, edge, edge);
    return isPlaceholderSample(context.getImageData(0, 0, edge, edge).data);
  } catch {
    context = null;
    return false;
  }
}
