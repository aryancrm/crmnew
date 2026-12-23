// A photo of a signature on paper made into an e-signature, as the HR Portal's SignatureCard
// (the user, 23 Dec: "It should be also allowed to upload an image of the esignature"): fitted
// into 900 × 300, the paper made transparent (grey paper and phone shadows too: each pixel is
// compared with the paper brightness around it, the ink filtered out first), then cropped to the
// ink with a small margin. The ink keeps its colour and fades out smoothly at its edges.

/** The photo as a PNG signature with a transparent background. */
export async function signatureFromPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo or image of your signature.");
  const image = await opened(file);
  const scale = Math.min(1, 900 / image.width, 300 / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("The photo couldn't be read.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  removePaper(context, canvas.width, canvas.height);
  // A signature is thin lines on paper: ink on well under a third of the picture. More than that
  // is a photo of something else (a room, a face, a dark page), refused rather than saved.
  const alpha = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let ink = 0;
  for (let i = 3; i < alpha.length; i += 4) if ((alpha[i] as number) > 128) ink++;
  if (ink / (canvas.width * canvas.height) > 0.3)
    throw new Error(
      "This doesn't look like a signature. Sign on plain white paper with a dark pen, take the photo close up, and try again.",
    );
  return trimmedPng(canvas);
}

function opened(file: File): Promise<HTMLImageElement> {
  return new Promise((done, fail) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      done(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      fail(new Error("This photo can't be opened here. Save it as JPG or PNG (or take a screenshot of it) and try again."));
    };
    image.src = url;
  });
}

function removePaper(context: CanvasRenderingContext2D, w: number, h: number) {
  const image = context.getImageData(0, 0, w, h);
  const d = image.data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++)
    lum[i] = 0.299 * (d[i * 4] as number) + 0.587 * (d[i * 4 + 1] as number) + 0.114 * (d[i * 4 + 2] as number);
  // Paper brightness: the brightest pixel nearby (wipes out the strokes), then averaged widely.
  const paper = boxBlur(maxFilter(lum, w, h, 6), w, h, Math.max(10, Math.round(Math.min(w, h) / 6)));
  for (let i = 0; i < w * h; i++) {
    const p = paper[i] as number;
    const dark = (p - (lum[i] as number)) / Math.max(p, 1);
    const t = Math.min(1, Math.max(0, (dark - 0.15) / 0.25));
    d[i * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t));
  }
  context.putImageData(image, 0, 0);
}

function maxFilter(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) m = Math.max(m, src[y * w + k] as number);
      tmp[y * w + x] = m;
    }
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      let m = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) m = Math.max(m, tmp[k * w + x] as number);
      out[y * w + x] = m;
    }
  return out;
}

function boxBlur(src: Float32Array, w: number, h: number, r: number) {
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      sum[(y + 1) * W + x + 1] =
        (src[y * w + x] as number) + (sum[y * W + x + 1] as number) + (sum[(y + 1) * W + x] as number) - (sum[y * W + x] as number);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h, y + r + 1);
      out[y * w + x] =
        ((sum[y1 * W + x1] as number) - (sum[y0 * W + x1] as number) - (sum[y1 * W + x0] as number) + (sum[y0 * W + x0] as number)) /
        ((x1 - x0) * (y1 - y0));
    }
  return out;
}

/** The canvas cropped to its ink (with a little margin), as a PNG; refuses a photo with no ink. */
export function trimmedPng(canvas: HTMLCanvasElement): Promise<Blob> {
  const context = canvas.getContext("2d");
  const { width: w, height: h } = canvas;
  const d = context?.getImageData(0, 0, w, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  if (d)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if ((d[(y * w + x) * 4 + 3] as number) > 10) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
  if (x1 < 0) return Promise.reject(new Error("No signature was found in the photo. Use a clear photo of dark ink on light paper."));
  const pad = 8;
  const sx = Math.max(0, x0 - pad);
  const sy = Math.max(0, y0 - pad);
  const out = document.createElement("canvas");
  out.width = Math.min(w, x1 + pad) - sx;
  out.height = Math.min(h, y1 + pad) - sy;
  out.getContext("2d")?.drawImage(canvas, sx, sy, out.width, out.height, 0, 0, out.width, out.height);
  return new Promise((done, fail) =>
    out.toBlob((blob) => (blob ? done(blob) : fail(new Error("The signature couldn't be saved."))), "image/png"),
  );
}
