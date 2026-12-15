import React, { useEffect, useState } from 'react';

interface FilterMaps {
  cardDisp: string;
  cardSpec: string;
  cardScale: string;
  pillDisp: string;
  pillSpec: string;
  pillScale: string;
}

function distInsideRoundedRect(px: number, py: number, w: number, h: number, r: number) {
  const cx = Math.max(r, Math.min(w - r, px));
  const cy = Math.max(r, Math.min(h - r, py));
  const dx = px - cx;
  const dy = py - cy;
  const distFromCore = Math.hypot(dx, dy);
  const inside = r - distFromCore;
  if (inside <= 0) return { dist: 0, nx: 0, ny: 0 };
  if (distFromCore > 1e-4) {
    return { dist: inside, nx: -dx / distFromCore, ny: -dy / distFromCore };
  }
  const minD = Math.min(px, w - px, py, h - py);
  if (minD === px) return { dist: minD, nx: 1, ny: 0 };
  if (minD === w - px) return { dist: minD, nx: -1, ny: 0 };
  if (minD === py) return { dist: minD, nx: 0, ny: 1 };
  return { dist: minD, nx: 0, ny: -1 };
}

function squircleHeight(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return Math.pow(Math.max(0, 1 - Math.pow(1 - x, 4)), 0.25);
}

function buildGlassMaps(
  w: number,
  h: number,
  radius: number,
  bezel: number,
  ior = 1.5,
  specIntensity = 0.42
): { disp: string; spec: string; scale: string } {
  const raw = new Float32Array(w * h * 2);
  let maxShift = 0.001;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const { dist, nx, ny } = distInsideRoundedRect(x + 0.5, y + 0.5, w, h, radius);
      if (dist > 0 && dist < bezel) {
        const t = dist / bezel;
        const eps = 0.004;
        const h0 = squircleHeight(Math.max(0, t - eps));
        const h1 = squircleHeight(Math.min(1, t + eps));
        const slope = (h1 - h0) / (2 * eps);
        const len = Math.hypot(slope, 1);
        const sinT1 = Math.min(0.98, Math.abs(-slope / len));
        const sinT2 = sinT1 / ior;
        const delta = Math.asin(sinT1) - Math.asin(Math.min(0.999, sinT2));
        const shift = (slope >= 0 ? 1 : -1) * Math.tan(delta) * (bezel * 0.55);
        const idx = (y * w + x) * 2;
        raw[idx] = nx * shift;
        raw[idx + 1] = ny * shift;
        const mag = Math.hypot(raw[idx]!, raw[idx + 1]!);
        if (mag > maxShift) maxShift = mag;
      }
    }
  }

  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = w;
  dispCanvas.height = h;
  const dCtx = dispCanvas.getContext('2d')!;
  const dImg = dCtx.createImageData(w, h);

  const specCanvas = document.createElement('canvas');
  specCanvas.width = w;
  specCanvas.height = h;
  const sCtx = specCanvas.getContext('2d')!;
  const sImg = sCtx.createImageData(w, h);

  const lx = Math.cos((315 * Math.PI) / 180);
  const ly = Math.sin((315 * Math.PI) / 180);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const pIdx = (y * w + x) * 4;
      const vIdx = (y * w + x) * 2;
      dImg.data[pIdx] = Math.round(128 + (raw[vIdx]! / maxShift) * 127);
      dImg.data[pIdx + 1] = Math.round(128 + (raw[vIdx + 1]! / maxShift) * 127);
      dImg.data[pIdx + 2] = 128;
      dImg.data[pIdx + 3] = 255;

      const { dist, nx, ny } = distInsideRoundedRect(x + 0.5, y + 0.5, w, h, radius);
      let spec = 0;
      if (dist > 0 && dist < bezel * 0.7) {
        const rim = 1 - dist / (bezel * 0.7);
        const dot = Math.max(0, nx * lx + ny * ly);
        spec = Math.min(1, (0.18 + 0.9 * Math.pow(dot, 2.4)) * Math.pow(rim, 2.3) * specIntensity);
      }
      const lum = Math.round(spec * 255);
      sImg.data[pIdx] = lum;
      sImg.data[pIdx + 1] = lum;
      sImg.data[pIdx + 2] = Math.min(255, Math.round(lum * 1.06));
      sImg.data[pIdx + 3] = 255;
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  sCtx.putImageData(sImg, 0, 0);

  return {
    disp: dispCanvas.toDataURL('image/png'),
    spec: specCanvas.toDataURL('image/png'),
    scale: (maxShift * 1.65).toFixed(2),
  };
}

export const LiquidGlassDefs: React.FC = () => {
  const [maps, setMaps] = useState<FilterMaps | null>(null);

  useEffect(() => {
    const card = buildGlassMaps(180, 196, 22, 22, 1.5, 0.36);
    const pill = buildGlassMaps(220, 44, 14, 14, 1.45, 0.3);
    setMaps({
      cardDisp: card.disp,
      cardSpec: card.spec,
      cardScale: card.scale,
      pillDisp: pill.disp,
      pillSpec: pill.spec,
      pillScale: pill.scale,
    });
  }, []);

  return (
    <>
      <div className="liquid-ambient-bg" aria-hidden="true">
        <div className="ambient-orb orb-1"></div>
        <div className="ambient-orb orb-2"></div>
        <div className="ambient-orb orb-3"></div>
        <div className="ambient-grid"></div>
      </div>

      {maps && (
        <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }} aria-hidden="true">
          <defs>
            <filter id="liquidGlassCard" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="1.4" result="blurred" />
              <feImage href={maps.cardDisp} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="disp" />
              <feDisplacementMap in="blurred" in2="disp" scale={maps.cardScale} xChannelSelector="R" yChannelSelector="G" result="refracted" />
              <feImage href={maps.cardSpec} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="spec" />
              <feBlend in="refracted" in2="spec" mode="screen" />
            </filter>

            <filter id="liquidGlassPill" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="1.1" result="blurred" />
              <feImage href={maps.pillDisp} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="disp" />
              <feDisplacementMap in="blurred" in2="disp" scale={maps.pillScale} xChannelSelector="R" yChannelSelector="G" result="refracted" />
              <feImage href={maps.pillSpec} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="spec" />
              <feBlend in="refracted" in2="spec" mode="screen" />
            </filter>
          </defs>
        </svg>
      )}
    </>
  );
};
