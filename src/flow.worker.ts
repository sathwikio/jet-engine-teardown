import { solve } from './potential';

onmessage = ({data}) => {
  const start = performance.now();
  try {
    const result = solve(data.grid, data.mean, data.bias);
    postMessage({...result, ms: performance.now()-start}, {transfer:[result.field.buffer]});
  } catch {
    postMessage(null);
  }
};
