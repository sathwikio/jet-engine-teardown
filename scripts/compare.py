"""Compare live inlet cases to independent sparse direct solves at 30 m/s."""
import subprocess
from pathlib import Path
import numpy as np
from solve import solve

root = Path(__file__).resolve().parent.parent
for bias in (-.4, 0, .4):
    source = f"""
    import {{ solve }} from './src/potential.ts';
    import {{ readFileSync }} from 'node:fs';
    const bytes = Uint8Array.from(readFileSync('public/exhaust.bin'));
    const result = solve(new Float32Array(bytes.buffer), 30, {bias});
    process.stdout.write(Buffer.from(result.field.buffer));
    """
    raw = subprocess.check_output(['node', '--input-type=module', '-e', source], cwd=root)
    live = np.frombuffer(raw, '<f4').reshape(111, 241, 4)[:, :, 2:]
    direct = solve(10, bias=bias)[:, :, 2:]
    refined = solve(20, bias=bias)[::2, ::2, 2:]
    agreement = np.linalg.norm(live-direct)/np.linalg.norm(direct)
    change = np.linalg.norm(direct-refined)/np.linalg.norm(refined)
    print('bias', bias, 'live vs direct', agreement, 'mesh change', change)
    assert agreement < 1e-4 and change < .03
