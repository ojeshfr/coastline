// Pure rendering-density policy. Dimensions are logical CSS pixels, not framebuffer pixels.
const clampRatio = ratio => Math.max(.35, Math.min(3, ratio));
const positive = (value, fallback = 1) => Number.isFinite(value) && value > 0 ? value : fallback;

/**
 * Fixed resolutions are bounding boxes, not aspect ratios: a widescreen or portrait
 * display fills its existing viewport without stretching the camera image. Auto uses
 * the quality/device cap and the performance controller's adaptive scale.
 */
export function renderPixelRatio({
  width, height, mode = 'auto', quality = 'high', mobile = false,
  devicePixelRatio = 1, adaptiveScale = 1
} = {}) {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return 1;
  if (mode === '1080' || mode === '720') {
    const landscape = width >= height;
    const longSide = mode === '1080' ? 1920 : 1280;
    const shortSide = mode === '1080' ? 1080 : 720;
    const maxWidth = landscape ? longSide : shortSide;
    const maxHeight = landscape ? shortSide : longSide;
    return clampRatio(Math.min(maxWidth / width, maxHeight / height));
  }
  const cap = quality === 'low' ? (mobile ? .90 : .94) : (mobile ? 1.25 : 1.65);
  return clampRatio(Math.min(positive(devicePixelRatio), cap) * positive(adaptiveScale));
}
