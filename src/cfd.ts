import { interpolateViridis, interpolateRdBu } from 'd3-scale-chromatic';
import { rgb } from 'd3-color';

// Row-major stations, then increasing radius. See scripts/solve.py.
const dialog = document.querySelector<HTMLDialogElement>('#cfd')!;
const canvas = dialog.querySelector('canvas')!;
const ctx = canvas.getContext('2d')!;
const select = dialog.querySelector('select')!;
const scale = dialog.querySelector<HTMLElement>('.scale')!;
const marker = dialog.querySelector('i')!;
const status = dialog.querySelector<HTMLElement>('[role=status]')!;
const nx = 111, nr = 241;
let field: Float32Array;
let station = 55, row = 120;
const offset = (i: number, j: number) => 4 * (i * nr + j);
const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));
const top = .94, span = .855;
const height = (r: number) => (top - r) / span;

function probe() {
  const k = offset(station, row);
  const [x, r, u, v] = field.subarray(k, k + 4);
  marker.style.left = station / (nx - 1) * 100 + '%';
  marker.style.top = height(r) * 100 + '%';
  dialog.querySelector('output')!.textContent =
    `x ${x.toFixed(3)} m   r ${r.toFixed(3)} m\nSpeed ${Math.hypot(u,v).toFixed(1)}   Axial ${u.toFixed(1)}   Radial ${v.toFixed(1)} m/s`;
}

const sequential = Array.from({length:257},(_,i) => rgb(interpolateViridis(i/256)));
const diverging = Array.from({length:257},(_,i) => rgb(interpolateRdBu(1-i/256)));
const raster = ctx.createImageData(canvas.width,canvas.height);
function draw() {
  const mode = select.selectedIndex;
  const radial = mode === 2;
  const palette = radial ? diverging : sequential;
  scale.style.backgroundImage = 'linear-gradient(to right,' +
    palette.filter((_,i) => i%8===0).join(',') + ')';
  scale.replaceChildren(...(radial ? ['≤−30','0','≥30 m/s'] : ['0','22.5','≥45 m/s']).map(text => {
    const label = document.createElement('span');
    label.textContent = text;
    return label;
  }));
  const lut = palette.map(c => [c.r,c.g,c.b]);
  const {width, height: h} = canvas;
  const image = raster;
  for (let px = 0; px < width; px++) {
    const i = clamp(px / (width-1)*(nx-1), nx-1);
    const lo = field[offset(i,0)+1], hi = field[offset(i,nr-1)+1];
    for (let py = 0; py < h; py++) {
      const r = top - py/(h-1)*span;
      if (r < lo || r > hi) continue;
      const k = offset(i,clamp((r-lo)/(hi-lo)*(nr-1),nr-1));
      const u = field[k+2], v = field[k+3];
      const t = radial ? (v+30)/60 : (mode ? u : Math.hypot(u,v))/45;
      const color = lut[clamp(t*256,256)];
      const p = 4*(py*width+px);
      image.data[p] = color[0];
      image.data[p+1] = color[1];
      image.data[p+2] = color[2];
      image.data[p+3] = 255;
    }
  }
  ctx.putImageData(image,0,0);
  // Equal-length direction glyphs in stretched plot coordinates.
  ctx.strokeStyle = radial ? '#132335bb' : '#ffffffcc';
  ctx.lineWidth = 2;
  for (let i=6;i<nx;i+=11) for (let j=12;j<nr;j+=24) {
    const k = offset(i,j);
    ctx.save();
    ctx.translate(i/(nx-1)*width,height(field[k+1])*h);
    ctx.rotate(Math.atan2(-field[k+3],3*field[k+2]));
    ctx.beginPath();
    ctx.moveTo(-16,0); ctx.lineTo(16,0);
    ctx.moveTo(8,-6); ctx.lineTo(16,0); ctx.lineTo(8,6);
    ctx.stroke();
    ctx.restore();
  }
  probe();
}

function point(e: PointerEvent) {
  const box = canvas.getBoundingClientRect();
  station = clamp((e.clientX-box.left)/box.width*(nx-1),nx-1);
  const r = top - (e.clientY-box.top)/box.height*span;
  const lo = field[offset(station,0)+1], hi = field[offset(station,nr-1)+1];
  row = clamp((r-lo)/(hi-lo)*(nr-1),nr-1);
  probe();
}
canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); point(e); };
canvas.onpointermove = e => { if (canvas.hasPointerCapture(e.pointerId)) point(e); };
canvas.onkeydown = e => {
  if (!e.key.startsWith('Arrow')) return;
  e.preventDefault();
  station = clamp(station + Number(e.key==='ArrowRight') - Number(e.key==='ArrowLeft'),nx-1);
  row = clamp(row + Number(e.key==='ArrowUp') - Number(e.key==='ArrowDown'),nr-1);
  probe();
};
select.onchange = draw;
let loading = false;
export async function loadField() {
  if (field || loading) return;
  loading = true;
  status.textContent = 'Loading field…';
  try {
    const response = await fetch(new URL('exhaust.bin', document.baseURI));
    const values = new Float32Array(await response.arrayBuffer());
    if (!response.ok || values.length !== nx*nr*4 || !values.every(Number.isFinite)) throw Error();
    reference = field = values;
    draw();
    status.hidden = true;
    dialog.querySelector('section')!.hidden = false;
  } catch {
    status.textContent = 'Field unavailable. Close and reopen to retry.';
  } finally {
    loading = false;
  }
}

let reference: Float32Array;
let worker: Worker | undefined;
const inlet = dialog.querySelector<HTMLSelectElement>('#inlet')!;
const mean = dialog.querySelector<HTMLInputElement>('#mean')!;
const quality = dialog.querySelector<HTMLElement>('#quality')!;
const control = dialog.querySelector<HTMLElement>('#speedControl')!;
function refresh() {
  worker?.terminate();
  worker = undefined;
  const offline = inlet.value === 'offline';
  control.hidden = offline;
  function fallback(message: string) {
    field = reference;
    inlet.value = 'offline';
    control.hidden = true;
    quality.textContent = message;
    draw();
  }
  if (offline) return fallback('');
  quality.textContent = 'Solving… Previous field shown';
  const fail = () => fallback('Solve failed · offline reference restored');
  try {
    const job = new Worker(new URL('./flow.worker.ts',import.meta.url),{type:'module'});
    worker = job;
    job.onerror = () => { if (worker===job) fail(); job.terminate(); };
    job.onmessage = ({data}) => {
      job.terminate();
      if (worker!==job) return;
      worker = undefined;
      if (!data) return fail();
      field = data.field;
      quality.textContent = `Solved in ${Math.round(data.ms)} ms · ${data.iterations} steps · flux error ${(100*data.error).toFixed(3)}%`;
      draw();
    };
    job.postMessage({grid:reference,mean:mean.valueAsNumber,bias:inlet.value==='axial'?null:Number(inlet.value)});
  } catch { fail(); }
}
mean.oninput = () => {
  dialog.querySelector('#meanValue')!.textContent = mean.value;
  refresh();
};
inlet.onchange = refresh;
