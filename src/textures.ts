import * as THREE from 'three';

const cache = new Map<string, THREE.CanvasTexture>();

function cachedTex(
  key: string,
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat: [number, number] = [1, 1],
  srgb = true,
): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (!g) throw new Error('no 2d context');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  cache.set(key, t);
  return t;
}

function makeRng(initial = 7) {
  let seed = initial;
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

export function brushedMetal(base = '#9aa1a8', rough = false): THREE.CanvasTexture {
  return cachedTex(`brush:${base}:${rough}`, 512, 512, (g, w, h) => {
    const rnd = makeRng(rough ? 29 : 7);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3600; i++) {
      const y = rnd() * h, x = rnd() * w, l = 24 + rnd() * 96;
      g.strokeStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.065)';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (rnd() - 0.5) * 1.2); g.stroke();
    }
    if (rough) {
      g.fillStyle = 'rgba(50,54,60,0.14)';
      for (let i = 0; i < 220; i++) g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 8, 1 + rnd() * 3);
    }
  }, [3, 2]);
}

export function brushedRoughnessMap(): THREE.CanvasTexture {
  return cachedTex('brush-rough', 256, 256, (g, w, h) => {
    const rnd = makeRng(91);
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2000; i++) {
      const y = rnd() * h, x = rnd() * w, l = 18 + rnd() * 70;
      const v = Math.floor(96 + rnd() * 64);
      g.strokeStyle = `rgb(${v},${v},${v})`;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke();
    }
  }, [4, 3], false);
}

export function nacelleTexture(): THREE.CanvasTexture {
  return cachedTex('nacelle', 1024, 512, (g, w, h) => {
    const rnd = makeRng(13);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#a8afb8'); grad.addColorStop(0.55, '#8c949e'); grad.addColorStop(1, '#6f7782');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    // subtle machined/composite panel seams
    g.strokeStyle = 'rgba(32,38,46,0.62)'; g.lineWidth = 2;
    for (const x of [0.18, 0.42, 0.66, 0.84]) { g.beginPath(); g.moveTo(x * w, 0); g.lineTo(x * w, h); g.stroke(); }
    for (const y of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(0, y * h); g.lineTo(w, y * h); g.stroke(); }
    // highlight bevel edge next to seams
    g.strokeStyle = 'rgba(220,232,245,0.16)'; g.lineWidth = 1;
    for (const x of [0.18, 0.42, 0.66, 0.84]) { g.beginPath(); g.moveTo(x * w + 2, 0); g.lineTo(x * w + 2, h); g.stroke(); }
    g.fillStyle = 'rgba(42,48,56,0.85)';
    const dots = (x0: number, y0: number, x1: number, y1: number, n: number) => {
      for (let i = 0; i <= n; i++) { g.beginPath(); g.arc(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 2.0, 0, 7); g.fill(); }
    };
    for (const x of [0.18, 0.42, 0.66, 0.84]) dots(x * w, 6, x * w, h - 6, 26);
    dots(0, 0.5 * h, w, 0.5 * h, 60);
    for (let i = 0; i < 120; i++) {
      g.strokeStyle = `rgba(95,98,104,${0.03 + rnd() * 0.06})`;
      const x = w * (0.55 + rnd() * 0.45), y = rnd() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20 + rnd() * 60, y); g.stroke();
    }
  });
}

export function combustorTexture(): THREE.CanvasTexture {
  return cachedTex('combustor', 1024, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#5a4332'); grad.addColorStop(0.32, '#8e623d'); grad.addColorStop(0.62, '#c87734'); grad.addColorStop(1, '#6c4b34');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    // thermal barrier liner tile grid
    g.strokeStyle = 'rgba(20,14,10,0.72)'; g.lineWidth = 2.5;
    for (let i = 0; i <= 24; i++) { g.beginPath(); g.moveTo(i * w / 24, 0); g.lineTo(i * w / 24, h); g.stroke(); }
    for (const y of [h * 0.25, h * 0.5, h * 0.75]) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    // effusion cooling & dilution ports (bright core glow through ports)
    for (let i = 0; i < 24; i++) {
      for (const y of [0.37, 0.63]) {
        for (let j = 0; j < 5; j++) {
          const px = (i + 0.18 + j * 0.16) * w / 24, py = y * h;
          g.fillStyle = 'rgba(255,190,95,0.92)';
          g.beginPath(); g.arc(px, py, 2.8, 0, 7); g.fill();
          g.strokeStyle = 'rgba(25,16,10,0.75)'; g.lineWidth = 1;
          g.stroke();
        }
      }
    }
  });
}

export function floorTexture(): THREE.CanvasTexture {
  return cachedTex('floor', 1024, 1024, (g, w, h) => {
    const rnd = makeRng(43);
    g.fillStyle = '#0d131c'; g.fillRect(0, 0, w, h);
    // subtle polished epoxy floor micro-variation
    for (let i = 0; i < 4500; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(180,205,235,0.016)' : 'rgba(0,0,0,0.04)';
      g.fillRect(rnd() * w, rnd() * h, 3, 3);
    }
    // dark expansion joints
    g.strokeStyle = 'rgba(4,7,11,0.85)'; g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, w - 3, h - 3);
    // subtle aerospace hangar safety-bay lines (matches reference warm floor markings)
    g.strokeStyle = 'rgba(195,146,66,0.22)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, h * 0.5); g.lineTo(w, h * 0.5); g.stroke();
    g.strokeStyle = 'rgba(195,146,66,0.10)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(w * 0.5, 0); g.lineTo(w * 0.5, h); g.stroke();
  }, [10, 10]);
}

export function spinnerTexture(): THREE.CanvasTexture {
  return cachedTex('spinner', 512, 256, (g, w, h) => {
    g.fillStyle = '#1d2229'; g.fillRect(0, 0, w, h);
    // subtle metallic tip sheen
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2c333d'); grad.addColorStop(0.5, '#1d2229'); grad.addColorStop(1, '#14181e');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    // iconic high-visibility safety swirl stripe on jet engine spinner
    g.strokeStyle = 'rgba(232,237,244,0.88)'; g.lineWidth = 12; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(w * 0.12, h * 0.18);
    g.bezierCurveTo(w * 0.45, h * 0.34, w * 0.62, h * 0.66, w * 0.90, h * 0.84);
    g.stroke();
  });
}

export function particleTexture(): THREE.CanvasTexture {
  return cachedTex('particle-glow', 64, 64, (g, w, h) => {
    const rad = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    rad.addColorStop(0, 'rgba(255,255,255,1)');
    rad.addColorStop(0.35, 'rgba(255,255,255,0.85)');
    rad.addColorStop(0.7, 'rgba(255,255,255,0.22)');
    rad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rad; g.fillRect(0, 0, w, h);
  }, [1, 1], false);
}
