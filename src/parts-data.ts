// Component manifest + verified public data for the Trent 1000 model.
// Sources:
//  S1  Rolls-Royce Trent 1000 reference summary of EASA type-certificate data
//      (en.wikipedia.org/wiki/Rolls-Royce_Trent_1000, accessed this session):
//      three-shaft layout; 1 LP (fan) + 8 IP + 6 HP compressor stages;
//      single annular combustor, 18 spray nozzles; 1 HP (13,391 rpm) +
//      1 IP (8,937 rpm) + 6 LP (2,683 rpm) turbines, HP counter-rotating;
//      length 4.738 m, fan 2.85 m, dry weight 5,936-6,120 kg,
//      pressure ratio 50:1, bypass >10:1, thrust 265.3-360.4 kN,
//      airflow 1,090-1,210 kg/s.
//  S2  Rolls-Royce Trent 1000 infographic (manufacturer, cited by S1).
//  S3  Illustrative design choices. The 22-blade count is not established by S1.

export interface ComponentSpec {
  label: string; value: string;
}
export interface Component {
  id: string; name: string; label: string; parent: string;
  /** assembled base position (engine axis = X, metres) */
  base: [number, number, number];
  /** exploded offset applied at explode=1 (metres, along X unless noted) */
  explodedOffset: [number, number, number];
  /** label anchor in module-local assembled coordinates */
  anchor: [number, number, number];
  spool: string; blurb: string; specs: ComponentSpec[];
  confidence: 'verified' | 'derived' | 'illustrative';
  sources: string[];
}

export const SOURCES = [
  { id: 'S1', title: 'Rolls-Royce Trent 1000 — EASA-derived specification summary', url: 'https://en.wikipedia.org/wiki/Rolls-Royce_Trent_1000' },
  { id: 'S2', title: 'Rolls-Royce Trent 1000 infographic (manufacturer)', url: 'https://www.rolls-royce.com' },
  { id: 'S3', title: 'Illustrative geometry (project design assumptions)', url: './ENGINE.md' },
];

export const ENGINE_FACTS: ComponentSpec[] = [
  { label: 'Configuration', value: 'Three-shaft high-bypass turbofan' },
  { label: 'Length', value: '4.738 m' },
  { label: 'Fan diameter', value: '2.85 m' },
  { label: 'Dry weight', value: '5,936–6,120 kg' },
  { label: 'Thrust', value: '265.3–360.4 kN' },
  { label: 'Pressure ratio', value: '50 : 1' },
  { label: 'Bypass ratio', value: '> 10 : 1' },
  { label: 'Airflow', value: '1,090–1,210 kg/s' },
  { label: 'Compressor', value: 'Fan (LP) + 8×IP + 6×HP stages' },
  { label: 'Combustor', value: 'Single annular, 18 spray nozzles' },
  { label: 'Turbines', value: '1×HP + 1×IP + 6×LP stages' },
];

export const COMPONENTS: Component[] = [
  { id: 'fan', name: 'Fan', label: 'Fan', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [-1.15, 0, 0], anchor: [-1.8, 1.62, 0], spool: 'LP · 2,683 rpm',
    blurb: 'A large, high-efficiency fan that draws in massive amounts of air, providing most of the engine\u2019s thrust. One swept-bladed LP stage, driven by the six-stage LP turbine through the outer coaxial shaft.',
    specs: [{ label: 'Diameter', value: '2.85 m' }, { label: 'Blades', value: '22 wide-chord swept (illustrative)' }, { label: 'Material', value: 'Titanium alloy' }, { label: 'Stages', value: '1 (LP compressor)' }],
    confidence: 'verified', sources: ['S1', 'S3'] },
  { id: 'ogv', name: 'Outlet guide vanes & bearing housing', label: 'Fan outlet guide vanes', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [-0.55, 0, 0], anchor: [-1.56, 1.55, 0], spool: 'Static',
    blurb: 'Fixed vanes behind the fan remove swirl and recover pressure for the bypass duct and core entry. The central housing carries the front shaft bearings.',
    specs: [{ label: 'Vanes', value: '24 modelled' }, { label: 'Role', value: 'De-swirl + structure' }],
    confidence: 'derived', sources: ['S1'] },
  { id: 'ipc', name: 'Intermediate-pressure compressor', label: 'IP Compressor', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [-0.18, 0, 0], anchor: [-0.95, 0.92, 0], spool: 'IP · 8,937 rpm',
    blurb: 'Eight axial stages compress core air ahead of the HP compressor. Driven by the single-stage IP turbine through the middle coaxial shaft; the 787\u2019s accessory power take-off comes from this spool.',
    specs: [{ label: 'Stages', value: '8 axial' }, { label: 'Rotor blades', value: '36–52 / stage (modelled)' }],
    confidence: 'verified', sources: ['S1'] },
  { id: 'hpc', name: 'High-pressure compressor', label: 'HP Compressor', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [0.18, 0, 0], anchor: [-0.08, 1.48, 0], spool: 'HP · 13,391 rpm · counter-rotating',
    blurb: 'Six compact stages deliver air to the combustor at the engine\u2019s 50:1 overall pressure ratio. The HP spool counter-rotates against the IP and LP spools.',
    specs: [{ label: 'Stages', value: '6 axial' }, { label: 'Rotor blades', value: '26–36 / stage (modelled)' }],
    confidence: 'verified', sources: ['S1'] },
  { id: 'combustor', name: 'Combustion chamber', label: 'Combustion Chamber', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [0.55, 0, 0], anchor: [0.55, 0.88, 0], spool: 'Static',
    blurb: 'A single annular chamber: delivery air mixes with fuel from 18 spray nozzles and burns continuously around the annulus. The amber tint here is illustrative of the hot section.',
    specs: [{ label: 'Type', value: 'Single annular' }, { label: 'Fuel nozzles', value: '18' }],
    confidence: 'verified', sources: ['S1'] },
  { id: 'hpt', name: 'High-pressure turbine', label: 'High-Pressure Turbine', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [0.92, 0, 0], anchor: [0.94, 1.56, 0], spool: 'HP · 13,391 rpm',
    blurb: 'One stage extracts the hottest energy in the engine to drive the HP compressor, turning opposite to the IP/LP spools. Blades are internally cooled on the real engine.',
    specs: [{ label: 'Stages', value: '1' }, { label: 'Blades', value: '72 modelled' }, { label: 'Drives', value: 'HP compressor' }],
    confidence: 'verified', sources: ['S1'] },
  { id: 'ipt', name: 'Intermediate-pressure turbine', label: 'IP Turbine', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [1.28, 0, 0], anchor: [1.26, 0.95, 0], spool: 'IP · 8,937 rpm',
    blurb: 'A single stage driving the eight-stage IP compressor through the middle shaft.',
    specs: [{ label: 'Stages', value: '1' }, { label: 'Blades', value: '84 modelled' }, { label: 'Drives', value: 'IP compressor' }],
    confidence: 'verified', sources: ['S1'] },
  { id: 'lpt', name: 'Low-pressure turbine', label: 'Low-Pressure Turbine', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [1.72, 0, 0], anchor: [1.75, 1.38, 0], spool: 'LP · 2,683 rpm',
    blurb: 'Six flaring stages harvest remaining exhaust energy and drive the fan through the long outer shaft. The annulus grows as pressure falls.',
    specs: [{ label: 'Stages', value: '6 axial' }, { label: 'Drives', value: 'Fan via LP shaft' }],
    confidence: 'verified', sources: ['S1'] },
  { id: 'exhaust', name: 'Exhaust nozzle', label: 'Exhaust Nozzle', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [2.15, 0, 0], anchor: [2.25, 1.32, 0], spool: 'Static',
    blurb: 'The core exhaust cone centres the hot core jet; the bypass stream from the fan exits around the nacelle and produces most of the thrust.',
    specs: [{ label: 'Core exit', value: 'LP turbine annulus' }, { label: 'Bypass exit', value: 'Nacelle trailing edge' }],
    confidence: 'derived', sources: ['S1'] },
  { id: 'nacelle', name: 'Nacelle & intake', label: 'Nacelle', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [0, 0, 0], anchor: [-2.0, 1.75, 0], spool: 'Static',
    blurb: 'Intake lip, core cowl and thrust-reverser cowl. In the teardown the intake moves forward and the cowl aft to expose the core. (Exploded offsets for its sub-assemblies are applied in the builder.)',
    specs: [{ label: 'Fan face', value: '2.85 m' }, { label: 'Role', value: 'Intake + reverser cowl' }],
    confidence: 'derived', sources: ['S1', 'S3'] },
  { id: 'shafts', name: 'Three coaxial shafts', label: 'Spool shafts', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [0.35, 0, 0], anchor: [0.8, -0.35, 0], spool: 'LP / IP / HP',
    blurb: 'Three independent concentric shafts are the Trent\u2019s defining layout. Teaching colours are used here (blue LP outer, gold IP middle, copper HP inner); real shafts are plain steel. Use Timeline \u2192 Components to separate them.',
    specs: [{ label: 'LP shaft', value: 'Outer · fan ↔ LP turbine' }, { label: 'IP shaft', value: 'Middle · IP comp ↔ IP turbine' }, { label: 'HP shaft', value: 'Inner · HP comp ↔ HP turbine' }],
    confidence: 'verified', sources: ['S1'] },
  { id: 'accessory', name: 'Accessory gearbox & services', label: 'Accessories', parent: 'engine',
    base: [0, 0, 0], explodedOffset: [0, -0.55, 0], anchor: [-1.05, -1.05, 0], spool: 'Driven from IP spool',
    blurb: 'Gearbox low on the front core driving fuel and oil pumps and the starter-generator, with fuel/oil pipework and the electronic engine control box. Power is taken from the IP spool on this bleedless 787 installation.',
    specs: [{ label: 'Drive', value: 'IP spool take-off' }, { label: 'Control', value: 'Electronic engine control (EEC)' }],
    confidence: 'derived', sources: ['S1'] },
  { id: 'stand', name: 'Maintenance stand', label: 'Stand', parent: 'ground',
    base: [0, 0, 0], explodedOffset: [0, 0, 0], anchor: [1.5, -1.7, 0], spool: 'Ground support',
    blurb: 'Handling trestles of the kind used for module changes in an overhaul shop. Not part of the engine.',
    specs: [{ label: 'Role', value: 'Module-change support' }],
    confidence: 'illustrative', sources: ['S3'] },
];

export const componentById = (id: string): Component | undefined => COMPONENTS.find(c => c.id === id);
