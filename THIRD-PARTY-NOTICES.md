# Third-party notices — Jet Engine Teardown

This project's own code is licensed under the Apache License 2.0 (see `LICENSE` and `NOTICE`).
This file covers third-party components only.

This file summarizes the third-party software used by this project. The full license texts
for runtime dependencies are shipped with the application in
[`public/CFD-LICENSES.txt`](public/CFD-LICENSES.txt) and are also copied to the built site
root as `/CFD-LICENSES.txt`.

## Runtime dependencies

| Package | Version (lockfile) | License |
| --- | --- | --- |
| `three` | 0.187.0 | MIT |
| `d3-color` | 3.1.1 | ISC |
| `d3-scale-chromatic` | 3.1.1 | ISC (includes ColorBrewer scheme terms in `public/CFD-LICENSES.txt`) |
| `d3-array` (transitive) | 3.2.5 | ISC |
| `d3-format` (transitive) | 3.1.3 | ISC |
| `d3-interpolate` (transitive) | 3.0.2 | ISC |
| `d3-scale` (transitive) | 4.0.3 | ISC |
| `d3-time` (transitive) | 3.1.1 | ISC |
| `d3-time-format` (transitive) | 4.1.1 | ISC |
| `internmap` (transitive) | 2.0.3 | ISC |

Exact resolved versions and integrity hashes are pinned in `package-lock.json`; all packages
resolve from `https://registry.npmjs.org`. `scripts/check-release.mjs` verifies that every
non-development lockfile package has its license text included in `public/CFD-LICENSES.txt`.

## Development dependencies

`typescript`, `vite`, `playwright-core`, `@types/three`, `@types/d3-color` and
`@types/d3-scale-chromatic` are used for building and testing only and are not part of the
deployed bundle.

## Assets

All 3D geometry, materials, textures and UI assets are authored for this project; no
third-party artwork, CAD models, HDRIs or fonts are redistributed. See
[`docs/ASSETS.md`](docs/ASSETS.md) for provenance details and the trademark/non-affiliation
notice.
