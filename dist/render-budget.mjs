// Shared raster budget for real 3D views. It scales the canvas, never the
// simulation clock or input cadence, so portrait and landscape remain fair.
export function renderSize(width, height, dpr = 1, {software = false, lowPower = false} = {}) {
  const w = Math.max(1, Number.isFinite(width) ? width : 1);
  const h = Math.max(1, Number.isFinite(height) ? height : 1);
  const maxPixels = software ? 520_000 : lowPower ? 1_050_000 : 2_100_000;
  const maxEdge = software ? 960 : lowPower ? 1_440 : 2_048;
  const ratio = Math.min(Math.max(0.01, Number.isFinite(dpr) ? dpr : 1),
    software ? 1 : 1.65, Math.sqrt(maxPixels / (w * h)), maxEdge / Math.max(w, h));
  return {width: Math.max(1, Math.floor(w * ratio)), height: Math.max(1, Math.floor(h * ratio)), ratio, maxPixels};
}

export function rendererBudget(renderer) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  return {software: /swiftshader|llvmpipe|software raster/i.test(name),
    lowPower: (globalThis.navigator?.hardwareConcurrency || 8) <= 4};
}
