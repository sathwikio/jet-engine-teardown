# Engine reference: Rolls-Royce Trent 1000

This project is an independent educational representation of a representative commercial
three-spool turbofan. The Rolls-Royce Trent 1000 provides the architectural reference; this
project is not affiliated with, sponsored by or endorsed by Rolls-Royce plc, and Rolls-Royce
and Trent are trademarks of Rolls-Royce plc.

The geometry and figures are illustrative. Dimensions, blade counts, stage details, materials
and internal arrangements are simplified or estimated unless marked verified in the component
manifest (`src/parts-data.ts`). Do not treat this model as maintenance documentation or
certified CAD.

## Module hierarchy (conceptual)

Nacelle and inlet; fan and spinner; bypass duct; intermediate-pressure compressor;
high-pressure compressor; annular combustor; high-pressure turbine; intermediate-pressure
turbine; low-pressure turbine; exhaust and nozzle; concentric spool shafts; accessory
structures. Show core and bypass flow separately. The three spool groups must be visually
distinguishable.

The component manifest records IDs, parent groups, assembled transforms, exploded offsets,
source references and confidence. Geometry assumptions are kept explicit; normalized
dimensions are used where verified dimensions are unavailable.

## Published reference data

The overview figures in the Info view come from the EASA-derived Trent 1000 specification
summary on Wikipedia (S1) and the manufacturer infographic cited by it (S2). They are
educational context only and should be checked against a dated primary source before being
presented as authoritative for a specific engine variant. See `docs/ASSETS.md` for the full
source and confidence notes.
