# Jet Engine Teardown

Explore a representative three-shaft turbofan in your browser. Separate the modules, inspect **54 selectable components**, then compare an illustrated airflow path with a computed cold-flow field.

> **Non-affiliation and trademark notice:** This is an independent educational project. It is not affiliated with, sponsored by, or endorsed by Rolls-Royce plc. Rolls-Royce and Trent are trademarks of Rolls-Royce plc; the name is used only to describe the engine architecture that inspired this representative model. It is not maintenance documentation, certified CAD, or manufacturer-approved data.

![Exploded engine with selectable modules and component inspection panel](docs/images/explore.png)

## Run locally

Use Node.js 24, npm and a WebGL 2 browser. No API key, backend or Python installation is needed to view the application.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite, normally [localhost on port 5173](http://127.0.0.1:5173/). To check the production bundle, run `npm run build` followed by `npm run preview -- --port 4173`.

## Explore the engine

| View | Try this |
| --- | --- |
| Explore and Teardown | Drag to orbit, pinch or scroll to zoom. Select a label or a mesh to inspect its role, materials and source confidence. Scrub from assembled to individual components. |
| Cross-section | Look inside the nacelle, switch camera views and toggle rotor spin. |
| Flow | Follow the animated core and bypass routes. These particles illustrate the working principle. |
| CFD | Probe the offline exhaust field, then choose a live inlet profile. Compare the value at the same point after changing mean velocity. |
| CFD → Explore 3D flow | Isolate one duct. Compare streamlines, a longitudinal plane, an annular slice and the hub surface. Set swirl and distortion to zero for the axisymmetric case. |

| Computed paths in the cutaway | Bypass wall and streamlines |
| --- | --- |
| ![Front paths through the passages](screenshots/cfd/front1440.jpg) | ![Scalar field on the inner bypass wall](screenshots/cfd/surface1440.jpg) |

[Explore on mobile](docs/images/phone.png) · [3D flow on mobile](screenshots/cfd/front390.jpg) · [Exhaust probe](docs/images/exhaust.jpg) · [Transverse section](screenshots/cfd/slice1440.jpg)

## What the colors mean

Read the selected scalar and scale in each view. The exhaust study solves a separate nozzle problem. The engine overlay uses steady, incompressible, inviscid potential flow in idealized annular passages downstream of the fan. The browser solves the base fields. A precomputed first circumferential harmonic represents inlet distortion, and prescribed circulation adds swirl. Throughflow and bypass split rescale linear solutions.

Only the passage boundaries constrain these paths. Blades are visual context. A path crossing a blade does not predict a physical interaction. The model omits blade work, viscous losses, wakes, turbulence, combustion, heat transfer and compressibility. Local peaks near sharp corners depend on mesh resolution. Use the results for education and numerical comparisons only. They cannot establish thrust, efficiency, safety margins or maintenance procedures.

## Architecture

| Layer | Implementation |
| --- | --- |
| Scene and interaction | [TypeScript entry](src/main.ts), Three.js, OrbitControls, CSS labels, on-demand rendering and a separate desktop inset |
| Parametric engine | [Assembly](src/engine.ts), [geometry](src/geometry.ts), [component manifest](src/parts-data.ts) and [inspection text](src/component-info.ts) |
| Domain and solver | [Passage stations](src/stations.json), [annular grid](src/annulus.ts), [potential solver](src/potential.ts), [exhaust](src/flow.worker.ts) and [passage](src/duct.worker.ts) workers |
| Field display | [Exhaust panel](src/cfd.ts), [3D overlay](src/duct-view.ts), [harmonic recovery](src/harmonic.ts) and [trajectory integration](src/trace.ts) |
| Offline verification | [SciPy exhaust solve](scripts/solve.py), [harmonic solve](scripts/harmonic.py), [solver comparison](scripts/compare.py) and three binary fields in `public/` |

## Verify a checkout

Install Chromium or Chrome and set `CHROME_PATH` to its executable if it is not at `/usr/bin/chromium`. Use a GPU-enabled machine for timing gates. Playwright Core does not download a browser.

```sh
npm test
```

This builds, checks the release files, runs the local numerical suites and runs the desktop and mobile browser suites serially. Each browser suite starts a private loopback preview. Captures go to `test-results/`. Browser tests use trusted local content only.

Numerical checks can also be run separately. For example, after installing `numpy` and `scipy` in a virtual environment, `python scripts/solve.py`, `python scripts/harmonic.py` and `python scripts/compare.py` regenerate the three binary fields in `public/`, and `node scripts/cdv.mjs` checks the NASA Glenn CDV reference table. Real hardware-GPU timing gates and real-device touch/accessibility checks remain open before any production release.

## Assets and provenance

All 3D geometry, materials, procedural textures, lighting and UI are authored for this project. No external CAD, GLB models, environment maps, photographs or other third-party artwork are included. The three binary fields in `public/` regenerate from the project's own scripts. See [docs/ASSETS.md](docs/ASSETS.md) for the full provenance and asset audit.

## Credits and licenses

- [Contributors and AI tooling](docs/CREDITS.md)
- [Asset provenance](docs/ASSETS.md)
- [Third-party notices](THIRD-PARTY-NOTICES.md) and full license texts in [public/CFD-LICENSES.txt](public/CFD-LICENSES.txt)
- [Engine reference notes](ENGINE.md)

## License

The project code is licensed under the **Apache License, Version 2.0** — see [LICENSE](LICENSE). Copies of `LICENSE` and `NOTICE` are also served with the built site as `public/LICENSE.txt` and `public/NOTICE.txt`. Third-party components remain under their own licenses; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and [public/CFD-LICENSES.txt](public/CFD-LICENSES.txt). Attribution and trademark information is recorded in [NOTICE](NOTICE). The license does not grant any right to use the Rolls-Royce or Trent trademarks.
