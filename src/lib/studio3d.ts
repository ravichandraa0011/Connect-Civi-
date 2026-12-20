export const ALL_STRUCTURE_IDS = [
  'cable_bridge',
  'metro_viaduct',
  'flyover_interchange',
  'steel_truss',
  'diagrid_tower',
  'moment_frame',
  'mass_timber',
  'deep_piles',
  'retention_wall',
  'tunnel_bore',
  'slope_stabilization',
  'marine_berth',
  'water_clarifier',
  'reservoir_dam',
  'foundation_cutaway',
  'home_cantilever',
  'home_coastal',
  'home_duplex',
] as const;

export type StructureId = (typeof ALL_STRUCTURE_IDS)[number];
export type FinishId = 'architectural_concrete' | 'weathered_steel' | 'warm_timber';
export type CameraPresetId = 'isometric' | 'elevation' | 'plan' | 'detail';
export type StructureCategory = 'bridges' | 'buildings' | 'geotech' | 'residential';

export const STRUCTURE_CATEGORY_LABELS: Record<StructureCategory, string> = {
  bridges: 'Bridges & Transit',
  buildings: 'Towers & Frames',
  geotech: 'Geotech & Water',
  residential: 'Residential Plans',
};

export const STRUCTURE_CATEGORY_MAP: Record<StructureId, StructureCategory> = {
  cable_bridge: 'bridges',
  metro_viaduct: 'bridges',
  flyover_interchange: 'bridges',
  steel_truss: 'bridges',
  diagrid_tower: 'buildings',
  moment_frame: 'buildings',
  mass_timber: 'buildings',
  deep_piles: 'geotech',
  retention_wall: 'geotech',
  tunnel_bore: 'geotech',
  slope_stabilization: 'geotech',
  marine_berth: 'geotech',
  water_clarifier: 'geotech',
  reservoir_dam: 'geotech',
  foundation_cutaway: 'residential',
  home_cantilever: 'residential',
  home_coastal: 'residential',
  home_duplex: 'residential',
};

export function getStructuresByCategory(category: StructureCategory | 'all'): StructureId[] {
  if (category === 'all') return [...ALL_STRUCTURE_IDS];
  return ALL_STRUCTURE_IDS.filter((id) => STRUCTURE_CATEGORY_MAP[id] === category);
}

export interface StructureSpec {
  id: StructureId;
  name: string;
  subtitle: string;
  spanMeters: number;
  maxLoadKn: number;
  safetyFactor: number;
  parts: Array<{
    key: string;
    label: string;
    role: string;
    materialNote: string;
    explodeOffset: [number, number, number];
  }>;
  cameraPresets: Record<
    CameraPresetId,
    {
      label: string;
      position: [number, number, number];
      target: [number, number, number];
    }
  >;
}

export const STRUCTURE_SPECS: Record<StructureId, StructureSpec> = {
  cable_bridge: {
    id: 'cable_bridge',
    name: 'Cable-Stayed River Span',
    subtitle: 'Twin concrete A-pylons with semi-fan stay cables and composite box deck',
    spanMeters: 168,
    maxLoadKn: 14500,
    safetyFactor: 2.35,
    parts: [
      {
        key: 'piers',
        label: 'Piers & Caissons',
        role: 'Transfers dead + live axial loads into bedrock strata',
        materialNote: 'Marine-grade C50/60 reinforced concrete',
        explodeOffset: [0, -1.6, 0],
      },
      {
        key: 'deck',
        label: 'Composite Box Deck',
        role: 'Resists bending moment and aerodynamic torsion across main span',
        materialNote: 'Orthotropic steel plate + asphalt wearing surface',
        explodeOffset: [0, 1.4, 0],
      },
      {
        key: 'pylons',
        label: 'Twin A-Frame Pylons',
        role: 'Channels vertical cable compression down to main piers',
        materialNote: 'Post-tensioned architectural concrete',
        explodeOffset: [0, 3.2, 0],
      },
      {
        key: 'cables',
        label: 'Semi-Fan Stay Cables',
        role: 'Suspends mid-span deck segments in pure axial tension',
        materialNote: 'HDPE-sheathed 1860 MPa prestressing strands',
        explodeOffset: [0, 4.4, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [19, 11.5, 20], target: [0, 3.4, 0] },
      elevation: { label: 'Side Span', position: [0, 5.2, 26], target: [0, 3.8, 0] },
      plan: { label: 'Top Plan', position: [0.01, 29, 0.01], target: [0, 1.5, 0] },
      detail: { label: 'Pylon Anchor', position: [9.5, 8.2, 9.5], target: [4.8, 6.2, 0] },
    },
  },
  moment_frame: {
    id: 'moment_frame',
    name: 'Seismic Moment-Frame Mid-Rise',
    subtitle: 'Four-story ductile steel frame with shear core and solar louver canopy',
    spanMeters: 24,
    maxLoadKn: 9800,
    safetyFactor: 2.6,
    parts: [
      {
        key: 'foundation',
        label: 'Mat Foundation & Core Base',
        role: 'Distributes overturning seismic base shear across soil pad',
        materialNote: '1.2 m reinforced concrete raft slab',
        explodeOffset: [0, -1.5, 0],
      },
      {
        key: 'frame',
        label: 'Steel Moment Frame',
        role: 'Absorbs lateral drift via rigid welded beam-column joints',
        materialNote: 'ASTM A992 structural wide-flange sections',
        explodeOffset: [0, 1.2, 0],
      },
      {
        key: 'slabs',
        label: 'Composite Floor Diaphragms',
        role: 'Ties perimeter frames into lateral core stiffness',
        materialNote: 'Metal deck with lightweight concrete topping',
        explodeOffset: [0, 2.0, 0],
      },
      {
        key: 'facade',
        label: 'Glazing & Solar Canopy',
        role: 'Envelope weather barrier and rooftop shading structure',
        materialNote: 'Low-iron insulated glazing + anodized aluminum louvers',
        explodeOffset: [0, 3.1, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [21, 14.5, 22], target: [0, 4.4, 0] },
      elevation: { label: 'Front Frame', position: [0, 5.5, 24], target: [0, 4.4, 0] },
      plan: { label: 'Top Plan', position: [0.01, 26, 0.01], target: [0, 2, 0] },
      detail: { label: 'Joint Detail', position: [7.8, 7.6, 8.2], target: [2.2, 5.1, 2.2] },
    },
  },
  foundation_cutaway: {
    id: 'foundation_cutaway',
    name: 'Residential Pier & Grade-Beam Cutaway',
    subtitle: 'Expansive-soil belled caissons with reinforced grade beams and sub-slab drainage',
    spanMeters: 14,
    maxLoadKn: 3200,
    safetyFactor: 2.9,
    parts: [
      {
        key: 'soil_bed',
        label: 'Compacted Gravel & French Drain',
        role: 'Controls hydrostatic pressure and capillary moisture',
        materialNote: 'Washed #57 crushed aggregate + perforated pipe',
        explodeOffset: [0, -1.4, 0],
      },
      {
        key: 'caissons',
        label: 'Belled Concrete Piers',
        role: 'Bypasses active topsoil to bear on stable clay/rock',
        materialNote: 'Drilled shaft concrete with spiral rebar cage',
        explodeOffset: [0, 0.2, 0],
      },
      {
        key: 'grade_beams',
        label: 'Reinforced Grade Beams',
        role: 'Bridges differential soil movement between deep piers',
        materialNote: 'Continuous #5 top/bottom longitudinal bar + stirrups',
        explodeOffset: [0, 2.0, 0],
      },
      {
        key: 'deck_framing',
        label: 'Sill Plate & Structural Framing',
        role: 'Supports residential superstructure floor diaphragm',
        materialNote: 'Pressure-treated sill + engineered timber joists',
        explodeOffset: [0, 3.8, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [14.5, 9.5, 14.5], target: [0, 1.8, 0] },
      elevation: { label: 'Section Cut', position: [0, 3.4, 17], target: [0, 1.8, 0] },
      plan: { label: 'Top Plan', position: [0.01, 20, 0.01], target: [0, 1, 0] },
      detail: { label: 'Pier Footing', position: [6.8, 4.2, 6.8], target: [2.2, 0.9, 2.2] },
    },
  },
  retention_wall: {
    id: 'retention_wall',
    name: 'Anchored Diaphragm Retention Wall',
    subtitle: 'Reinforced concrete slurry wall with multi-tier high-tensile ground anchors and wale beams',
    spanMeters: 32,
    maxLoadKn: 11200,
    safetyFactor: 2.7,
    parts: [
      {
        key: 'excavation_base',
        label: 'Foundation Mud Slab & Sump',
        role: 'Provides dry working surface and collects base seepage',
        materialNote: 'C20/25 lean concrete blinding layer',
        explodeOffset: [0, -1.5, 0],
      },
      {
        key: 'slurry_wall',
        label: 'Diaphragm Concrete Wall',
        role: 'Resists lateral earth pressure and groundwater ingress',
        materialNote: '0.8m thick reinforced structural concrete slurry wall',
        explodeOffset: [0, 0, -1.2],
      },
      {
        key: 'ground_anchors',
        label: 'Multi-Tier Ground Anchors',
        role: 'Transfers lateral soil thrust into stable deep rock anchors',
        materialNote: 'Prestressed steel tendon strands in pressure-grouted boreholes',
        explodeOffset: [-1.8, 1.2, 0],
      },
      {
        key: 'wale_beams',
        label: 'Steel Wale Beams & Bracing',
        role: 'Distributes anchor prestress evenly across slurry wall panels',
        materialNote: 'Heavy W-section structural steel walers',
        explodeOffset: [0, 2.4, 0.8],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [18, 12, 18], target: [0, 3, 0] },
      elevation: { label: 'Wall Section', position: [0, 4, 22], target: [0, 3, 0] },
      plan: { label: 'Top Plan', position: [0.01, 25, 0.01], target: [0, 1.5, 0] },
      detail: { label: 'Anchor Head', position: [6, 7, 6], target: [1.5, 3.5, 0] },
    },
  },
  steel_truss: {
    id: 'steel_truss',
    name: 'Long-Span Pratt Steel Truss Bridge',
    subtitle: 'Bolted structural steel Warren/Pratt truss girders on massive reinforced concrete abutments',
    spanMeters: 120,
    maxLoadKn: 12800,
    safetyFactor: 2.5,
    parts: [
      {
        key: 'abutments',
        label: 'Concrete Abutments & Bearings',
        role: 'Transfers vertical truss reactions and thermal expansion movement',
        materialNote: 'Heavy mass concrete abutment seats + elastomeric pads',
        explodeOffset: [0, -1.5, 0],
      },
      {
        key: 'bottom_chord',
        label: 'Bottom Chord Members',
        role: 'Resists global longitudinal tensile stresses across main span',
        materialNote: 'Heavy welded steel box sections',
        explodeOffset: [0, 0.5, 0],
      },
      {
        key: 'web_members',
        label: 'Pratt Truss Web Struts',
        role: 'Alternating diagonal tension and vertical compression web network',
        materialNote: 'ASTM A992 structural steel channels and angles',
        explodeOffset: [0, 2.2, 0],
      },
      {
        key: 'truss_deck',
        label: 'Reinforced Concrete Deck Slab',
        role: 'Carries vehicular and pedestrian traffic directly to floor beams',
        materialNote: 'Cast-in-place concrete deck with asphalt wearing surface',
        explodeOffset: [0, 3.8, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [20, 13, 20], target: [0, 3.5, 0] },
      elevation: { label: 'Truss Elevation', position: [0, 5, 26], target: [0, 3.5, 0] },
      plan: { label: 'Top Plan', position: [0.01, 28, 0.01], target: [0, 2, 0] },
      detail: { label: 'Gusset Joint', position: [8, 7, 8], target: [3, 4, 0] },
    },
  },
  reservoir_dam: {
    id: 'reservoir_dam',
    name: 'Concrete Gravity Dam & Spillway',
    subtitle: 'Mass-concrete gravity dam with ogee crest spillway, radial gates, and downstream energy dissipator',
    spanMeters: 95,
    maxLoadKn: 24000,
    safetyFactor: 3.1,
    parts: [
      {
        key: 'cutoff_wall',
        label: 'Rock Foundation & Cutoff',
        role: 'Anchors dam body against sliding and controls under-seepage',
        materialNote: 'Grouted bedrock foundation + cement curtain',
        explodeOffset: [0, -1.8, 0],
      },
      {
        key: 'gravity_body',
        label: 'Mass Concrete Gravity Body',
        role: 'Resists hydrostatic water pressure entirely via self-weight stability',
        materialNote: 'Low-heat Portland pozzolana mass concrete',
        explodeOffset: [0, 1.0, -1.0],
      },
      {
        key: 'ogee_spillway',
        label: 'Ogee Crest & Radial Gates',
        role: 'Controlled discharge of flood flows over aerodynamic spillway profile',
        materialNote: 'Steel radial crest gates + aerated concrete ogee chute',
        explodeOffset: [0, 3.2, 0],
      },
      {
        key: 'stilling_basin',
        label: 'Downstream Stilling Basin',
        role: 'Dissipates high-velocity kinetic energy of plunging floodwaters',
        materialNote: 'Baffle blocks and reinforced concrete apron slab',
        explodeOffset: [0, 0.5, 2.2],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [22, 14, 22], target: [0, 4, 0] },
      elevation: { label: 'Dam Section', position: [0, 6, 28], target: [0, 4, 0] },
      plan: { label: 'Top Plan', position: [0.01, 30, 0.01], target: [0, 2, 0] },
      detail: { label: 'Ogee Crest', position: [9, 9, 9], target: [2, 5, 0] },
    },
  },
  slope_stabilization: {
    id: 'slope_stabilization',
    name: 'Soil-Nail & Shotcrete Slope Wall',
    subtitle: 'Steep excavation slope reinforced with drilled steel soil nails, welded wire mesh, and pneumatic shotcrete',
    spanMeters: 28,
    maxLoadKn: 8500,
    safetyFactor: 2.6,
    parts: [
      {
        key: 'stable_subgrade',
        label: 'Compacted Bedrock & Toe Drain',
        role: 'Provides baseline slope stability and subterranean water drainage',
        materialNote: 'In-situ weathered rock + crushed stone drainage trench',
        explodeOffset: [0, -1.5, 0],
      },
      {
        key: 'soil_nails',
        label: 'Drilled Grout Soil Nails',
        role: 'In-situ passive reinforcement bars creating a coherent gravity mass',
        materialNote: 'Epoxy-coated steel tension bars in pressure-grouted drill holes',
        explodeOffset: [-1.5, 1.0, 1.2],
      },
      {
        key: 'wire_mesh',
        label: 'Welded Wire Mesh Facing',
        role: 'Provides tensile surface reinforcement between nail heads',
        materialNote: 'Galvanized high-tensile steel double-twist mesh',
        explodeOffset: [0, 2.0, 0.6],
      },
      {
        key: 'shotcrete_facing',
        label: 'Pneumatic Shotcrete Wall',
        role: 'Seals slope face against weathering and surface erosion',
        materialNote: '150mm fiber-reinforced sprayed concrete facing',
        explodeOffset: [0, 2.6, 1.4],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [17, 11, 17], target: [0, 3, 0] },
      elevation: { label: 'Slope Face', position: [0, 4, 22], target: [0, 3, 0] },
      plan: { label: 'Top Plan', position: [0.01, 24, 0.01], target: [0, 1.5, 0] },
      detail: { label: 'Nail Head', position: [6, 6, 6], target: [2, 3, 1] },
    },
  },
  tunnel_bore: {
    id: 'tunnel_bore',
    name: 'Segmental Shield Tunnel Bore',
    subtitle: 'Cutaway arterial road plaza and precast segmental utility tunnel bore with invert rail slab',
    spanMeters: 11,
    maxLoadKn: 15000,
    safetyFactor: 2.8,
    parts: [
      {
        key: 'ground_strata',
        label: 'Surrounding Rock & Soil Mass',
        role: 'Geological overburden load supported by tunnel ring liner',
        materialNote: 'Stiff clay and weathered rock strata',
        explodeOffset: [0, -1.6, 0],
      },
      {
        key: 'precast_rings',
        label: 'Precast Concrete Segments',
        role: 'Bolted curved segments resisting active hydrostatic and soil pressure',
        materialNote: 'C50/60 steel-fiber reinforced precast concrete rings',
        explodeOffset: [0, 0, -1.5],
      },
      {
        key: 'invert_slab',
        label: 'Invert Utility Flat Slab',
        role: 'Forms flat internal roadway/rail base and houses drainage ducts',
        materialNote: 'Cast-in-place reinforced concrete invert slab',
        explodeOffset: [0, -0.8, 0],
      },
      {
        key: 'walkway_ducts',
        label: 'Walkway & Ventilation Duct',
        role: 'Provides emergency egress and services cable routing',
        materialNote: 'Precast service benching + stainless steel brackets',
        explodeOffset: [0, 1.8, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [16, 11, 16], target: [0, 2.5, 0] },
      elevation: { label: 'Bore Profile', position: [0, 3, 20], target: [0, 2.5, 0] },
      plan: { label: 'Top Plan', position: [0.01, 22, 0.01], target: [0, 1, 0] },
      detail: { label: 'Segment Joint', position: [5, 5, 5], target: [1.5, 2, 0] },
    },
  },
  deep_piles: {
    id: 'deep_piles',
    name: 'Deep Bored Pile Foundation & Shoring',
    subtitle: 'Rock-socketed bored cast-in-situ concrete piles, reinforced mat pile cap, and anchored secant shoring wall',
    spanMeters: 36,
    maxLoadKn: 38000,
    safetyFactor: 3.0,
    parts: [
      {
        key: 'bored_piles',
        label: 'Bored Cast-In-Situ Piles',
        role: 'Transfers heavy commercial column loads into hard basalt bedrock strata',
        materialNote: '1200mm bored concrete shafts with longitudinal T32 steel cages',
        explodeOffset: [0, -2.6, 0],
      },
      {
        key: 'pile_cap',
        label: 'Reinforced Concrete Mat & Pile Cap',
        role: 'Binds pile group into monolithic foundation distributing skyscraper base shear',
        materialNote: '2.5m thick heavily reinforced C45/55 concrete raft',
        explodeOffset: [0, 0.4, 0],
      },
      {
        key: 'secant_wall',
        label: 'Secant Perimeter Shoring Wall',
        role: 'Retains deep basement excavation and halts hydrostatic groundwater ingress',
        materialNote: 'Interlocking male-female concrete piles with steel H-beam cores',
        explodeOffset: [-2.0, 1.2, 0],
      },
      {
        key: 'prestress_tiebacks',
        label: 'Prestressed Tieback Anchors',
        role: 'Restrains shoring wall against overturning lateral soil thrust',
        materialNote: 'Multi-strand high-yield steel tendons grouted into rock sockets',
        explodeOffset: [-3.2, 2.0, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [20, 14, 20], target: [0, 2, 0] },
      elevation: { label: 'Pile Elevation', position: [0, 4, 24], target: [0, 2, 0] },
      plan: { label: 'Top Plan', position: [0.01, 26, 0.01], target: [0, 1, 0] },
      detail: { label: 'Pile Socket', position: [8, 5, 8], target: [2, 1, 1] },
    },
  },
  mass_timber: {
    id: 'mass_timber',
    name: 'Mass-Timber Portal Frame & Bioswales',
    subtitle: 'Cross-laminated timber diaphragms, glulam columns & beams, solar louver trellis, and engineered rainwater bioswales',
    spanMeters: 28,
    maxLoadKn: 7200,
    safetyFactor: 2.85,
    parts: [
      {
        key: 'bioswales',
        label: 'Engineered Bioswales & Drainage Basin',
        role: 'Percolates storm runoff and filters campus rainwater through gravel strata',
        materialNote: 'Graded aggregate, perforated sub-drain, and native bio-retention soil',
        explodeOffset: [0, -1.5, 0],
      },
      {
        key: 'glulam_frame',
        label: 'Glulam Columns & Portal Beams',
        role: 'Primary carbon-negative gravity and lateral load-resisting mass-timber structure',
        materialNote: 'Glue-laminated European spruce GL28h with concealed steel knife-plates',
        explodeOffset: [0, 1.2, 0],
      },
      {
        key: 'clt_slabs',
        label: 'Cross-Laminated Timber Slabs',
        role: 'High-strength horizontal floor and roof diaphragms spanning between portal bents',
        materialNote: '5-ply cross-laminated structural timber panels',
        explodeOffset: [0, 2.5, 0],
      },
      {
        key: 'solar_trellis',
        label: 'Rooftop Solar Pergola & Louvers',
        role: 'Shades building envelope and houses integrated photovoltaic generation array',
        materialNote: 'Architectural blackened steel framing + bifacial PV modules',
        explodeOffset: [0, 3.8, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [18, 12, 18], target: [0, 3.2, 0] },
      elevation: { label: 'Frame Front', position: [0, 5, 22], target: [0, 3.2, 0] },
      plan: { label: 'Top Plan', position: [0.01, 24, 0.01], target: [0, 1.5, 0] },
      detail: { label: 'Timber Joint', position: [7, 6, 7], target: [2, 3.5, 1] },
    },
  },
  metro_viaduct: {
    id: 'metro_viaduct',
    name: 'Precast Segmental Metro Viaduct',
    subtitle: 'Hammerhead concrete piers, post-tensioned U-trough box girders, twin rail tracks, and shear-wall tower core',
    spanMeters: 34,
    maxLoadKn: 16400,
    safetyFactor: 2.65,
    parts: [
      {
        key: 'viaduct_piers',
        label: 'Hammerhead Viaduct Piers',
        role: 'Transfers elevated train axle braking and vertical loads to deep pile caps',
        materialNote: 'Cast-in-situ C45/55 concrete shaft with flared pier cap',
        explodeOffset: [0, -1.6, 0],
      },
      {
        key: 'box_girder',
        label: 'Segmental Box-Girder Deck',
        role: 'Post-tensioned precast trapezoidal segments resisting continuous flexure',
        materialNote: 'Match-cast epoxy-jointed C55 concrete segments',
        explodeOffset: [0, 1.4, 0],
      },
      {
        key: 'rail_tracks',
        label: 'Ballastless Rail & OHE Masts',
        role: 'Guides twin metro tracks with concrete plinths and overhead catenary masts',
        materialNote: 'UIC 60 rail profiles on elastomer-damped track slabs',
        explodeOffset: [0, 2.8, 0],
      },
      {
        key: 'tower_core',
        label: 'Adjacent Shear-Wall Tower Core',
        role: 'Resists lateral wind and seismic shear for integrated station-side high-rise',
        materialNote: 'Reinforced concrete coupled core + perimeter floor plates',
        explodeOffset: [0, 1.8, -1.8],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [19, 12, 19], target: [0, 3.8, 0] },
      elevation: { label: 'Viaduct Span', position: [0, 5.5, 24], target: [0, 3.8, 0] },
      plan: { label: 'Top Plan', position: [0.01, 26, 0.01], target: [0, 2, 0] },
      detail: { label: 'Pier Saddle', position: [8, 7, 8], target: [-4.5, 3.5, 0] },
    },
  },
  flyover_interchange: {
    id: 'flyover_interchange',
    name: 'Expressway & Flyover Interchange',
    subtitle: 'Dual-level expressway box-girder flyover, composite ramp deck, MSE abutment walls, and median barriers',
    spanMeters: 48,
    maxLoadKn: 18200,
    safetyFactor: 2.55,
    parts: [
      {
        key: 'mse_abutments',
        label: 'MSE Retaining Ramp Abutments',
        role: 'Retains compacted highway approach embankment with precast concrete panels',
        materialNote: 'Mechanically stabilized earth wall + polymer geogrid strips',
        explodeOffset: [0, -1.4, 0],
      },
      {
        key: 'portal_piers',
        label: 'Multi-Column Portal Piers',
        role: 'Straddles lower six-lane arterial roadway to support upper flyover crosshead',
        materialNote: 'Post-tensioned reinforced concrete portal bent',
        explodeOffset: [0, 0.4, 0],
      },
      {
        key: 'flyover_girders',
        label: 'Composite Steel-Concrete Flyover',
        role: 'Carries uninterrupted grade-separated highway lanes across interchange',
        materialNote: 'Weathering steel I-girders + cast-in-place deck slab',
        explodeOffset: [0, 2.4, 0],
      },
      {
        key: 'crash_barriers',
        label: 'New Jersey Barriers & Lighting',
        role: 'Redirects errant highway vehicles and supports corridor luminaire masts',
        materialNote: 'Slip-formed reinforced concrete barrier + galvanized steel poles',
        explodeOffset: [0, 3.8, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [21, 13, 21], target: [0, 3.5, 0] },
      elevation: { label: 'Interchange Cut', position: [0, 5.2, 25], target: [0, 3.5, 0] },
      plan: { label: 'Top Plan', position: [0.01, 28, 0.01], target: [0, 2, 0] },
      detail: { label: 'Portal Bent', position: [8.5, 6.8, 8.5], target: [0, 3.6, 0] },
    },
  },
  diagrid_tower: {
    id: 'diagrid_tower',
    name: 'Diagrid Core-and-Outrigger Tower',
    subtitle: 'Eight-story perimeter steel diagrid exoskeleton, central concrete core, outrigger truss belt, and roof crown',
    spanMeters: 30,
    maxLoadKn: 29500,
    safetyFactor: 2.75,
    parts: [
      {
        key: 'shear_core',
        label: 'Central Reinforced Shear Core',
        role: 'Carries gravity elevator shaft loads and core overturning moment',
        materialNote: 'High-strength C60/75 concrete slip-formed core walls',
        explodeOffset: [0, -1.6, 0],
      },
      {
        key: 'diagrid_exo',
        label: 'Perimeter Steel Diagrid Grid',
        role: 'Triangulated diagonal steel columns carrying gravity + lateral wind shear',
        materialNote: 'Concrete-filled steel tubular (CFST) diagrid nodes',
        explodeOffset: [0, 1.2, 0],
      },
      {
        key: 'outrigger_plates',
        label: 'Outrigger Belt & Floor Plates',
        role: 'Couples perimeter diagrid stiffness directly into central concrete core',
        materialNote: 'Composite metal deck slabs + deep steel outrigger trusses',
        explodeOffset: [0, 2.4, 0],
      },
      {
        key: 'crown_curtain',
        label: 'Unitized Curtain Wall & Crown',
        role: 'Aerodynamic facade enclosure with rooftop mechanical screen & hoist',
        materialNote: 'Double-glazed low-E curtain wall + aluminum mullions',
        explodeOffset: [0, 3.8, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [22, 16, 22], target: [0, 6.2, 0] },
      elevation: { label: 'Tower Elevation', position: [0, 7.5, 25], target: [0, 6.2, 0] },
      plan: { label: 'Top Plan', position: [0.01, 28, 0.01], target: [0, 4, 0] },
      detail: { label: 'Diagrid Node', position: [9, 9.5, 9], target: [3, 6.5, 3] },
    },
  },
  marine_berth: {
    id: 'marine_berth',
    name: 'Breakwater & Container Berth',
    subtitle: 'Rubble-mound armor breakwater, marine-pile quay deck, precast diaphragm berth wall, and container crane rails',
    spanMeters: 42,
    maxLoadKn: 21000,
    safetyFactor: 2.85,
    parts: [
      {
        key: 'armor_breakwater',
        label: 'Rubble-Mound Armor Breakwater',
        role: 'Dissipates cyclonic wave energy before reaching deep-draft container berths',
        materialNote: 'Graded granite core + interlocking precast concrete armor units',
        explodeOffset: [0, -1.2, 2.2],
      },
      {
        key: 'quay_piles',
        label: 'Marine Concrete Piles & Wall',
        role: 'Resists berth wave uplift, bollard pull, and container crane wheel loads',
        materialNote: 'Sulfate-resistant silica-fume C50 marine concrete',
        explodeOffset: [0, -1.6, 0],
      },
      {
        key: 'berth_deck',
        label: 'Heavy-Duty Container Wharf Deck',
        role: 'Supports stacked TEU container loads and mobile harbor equipment',
        materialNote: 'Precast prestressed soffit panels + cast-in-place topping slab',
        explodeOffset: [0, 1.5, 0],
      },
      {
        key: 'crane_gantry',
        label: 'Ship-to-Shore Crane Rail Beams',
        role: 'Guides 65-ton container crane bogies along seaward and landward rails',
        materialNote: 'Deep reinforced crane girder + A120 welded steel crane rails',
        explodeOffset: [0, 3.4, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [20, 12.5, 20], target: [0, 2.8, 0] },
      elevation: { label: 'Berth Profile', position: [0, 4.5, 24], target: [0, 2.8, 0] },
      plan: { label: 'Top Plan', position: [0.01, 26, 0.01], target: [0, 1.5, 0] },
      detail: { label: 'Quay Fender', position: [8, 5.5, 8], target: [0, 2.5, 2] },
    },
  },
  water_clarifier: {
    id: 'water_clarifier',
    name: 'Circular Clarifier & SBR Basins',
    subtitle: 'Post-tensioned circular clarifier tank, radial scraper truss bridge, aeration basins, and storm outfall weir',
    spanMeters: 26,
    maxLoadKn: 13500,
    safetyFactor: 2.95,
    parts: [
      {
        key: 'basin_raft',
        label: 'Uplift-Anchored Base Slab',
        role: 'Resists groundwater buoyancy during tank dewatering maintenance cycles',
        materialNote: 'Waterproof crystalline-admixture reinforced concrete mat',
        explodeOffset: [0, -1.5, 0],
      },
      {
        key: 'clarifier_wall',
        label: 'Post-Tensioned Circular Ring Wall',
        role: 'Contains hydrostatic hoop tension without flexural cracking',
        materialNote: 'Circumferential prestressed concrete wall + epoxy lining',
        explodeOffset: [0, 0.8, 0],
      },
      {
        key: 'aeration_tanks',
        label: 'SBR Aeration & Baffle Basins',
        role: 'Sequencing batch biological aeration chambers with hydraulic baffle walls',
        materialNote: 'Monolithic reinforced concrete divider walls & weir launders',
        explodeOffset: [2.2, 0.8, 0],
      },
      {
        key: 'scraper_bridge',
        label: 'Radial Steel Scraper Truss Bridge',
        role: 'Drives central sludge rake assembly and supports operator inspection walkway',
        materialNote: 'Hot-dip galvanized steel truss + aluminum grating',
        explodeOffset: [0, 3.0, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [19, 12.5, 19], target: [0, 2.2, 0] },
      elevation: { label: 'Tank Section', position: [0, 4.5, 23], target: [0, 2.2, 0] },
      plan: { label: 'Top Plan', position: [0.01, 25, 0.01], target: [0, 1, 0] },
      detail: { label: 'Center Pier', position: [7, 6, 7], target: [-2.5, 2.5, 0] },
    },
  },
  home_cantilever: {
    id: 'home_cantilever',
    name: 'Hillside Cantilevered Steel Home',
    subtitle: 'Stepped slope piers, 4.2m structural steel I-beam deck cantilever, masonry core, and glazed living pavilion',
    spanMeters: 16,
    maxLoadKn: 4100,
    safetyFactor: 2.8,
    parts: [
      {
        key: 'hillside_piers',
        label: 'Stepped Limestone Piers',
        role: 'Anchors sloped residential footprint into competent hillside bedrock',
        materialNote: 'Drilled reinforced concrete piers with uphill grade tie-beams',
        explodeOffset: [0, -1.5, 0],
      },
      {
        key: 'cantilever_beams',
        label: 'Cantilever Steel Deck Framing',
        role: 'Projects 4.2m clear living terrace out over steep limestone slope',
        materialNote: 'ASTM A992 painted wide-flange steel girders + cross-bracing',
        explodeOffset: [0, 1.0, 0],
      },
      {
        key: 'masonry_core',
        label: 'Structural Shear Core & Walls',
        role: 'Provides rear counterweight stability and lateral seismic resistance',
        materialNote: 'Grouted architectural concrete block + steel tie-down rods',
        explodeOffset: [0, 2.0, -1.2],
      },
      {
        key: 'pavilion_roof',
        label: 'Glazed Pavilion & Roof Canopy',
        role: 'Lightweight steel-and-timber roof overhang shielding panoramic glazing',
        materialNote: 'Insulated low-iron curtain glazing + steel fascia beams',
        explodeOffset: [0, 3.4, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [16, 10, 16], target: [0, 2.6, 0] },
      elevation: { label: 'Slope Profile', position: [18, 4.2, 0], target: [0, 2.6, 0] },
      plan: { label: 'Top Plan', position: [0.01, 22, 0.01], target: [0, 1.5, 0] },
      detail: { label: 'Cantilever Beam', position: [8, 5, 8], target: [0, 2.5, 3] },
    },
  },
  home_coastal: {
    id: 'home_coastal',
    name: 'Elevated Coastal Pier Residence',
    subtitle: 'Marine-grade concrete stilt columns raised above flood datum with stainless X-bracing and hurricane roof truss',
    spanMeters: 14,
    maxLoadKn: 3600,
    safetyFactor: 2.9,
    parts: [
      {
        key: 'marine_stilts',
        label: 'Elevated Marine Concrete Stilts',
        role: 'Raises residential living floor 3.4m above base flood surge elevation',
        materialNote: 'Epoxy-coated rebar in sulfate-resistant marine concrete columns',
        explodeOffset: [0, -1.6, 0],
      },
      {
        key: 'x_bracing',
        label: 'Stainless Tension X-Bracing',
        role: 'Resists coastal hurricane wind lateral drift across open stilt bay',
        materialNote: '316L marine stainless steel tension rods + turnbuckles',
        explodeOffset: [0, 0.2, 0],
      },
      {
        key: 'elevated_deck',
        label: 'Elevated Floor Diaphragm & Deck',
        role: 'Monolithic structural concrete/timber podium supporting coastal residence',
        materialNote: 'Post-tensioned concrete perimeter beams + treated timber deck',
        explodeOffset: [0, 1.8, 0],
      },
      {
        key: 'hipped_roof',
        label: 'Uplift-Strapped Roof & Enclosure',
        role: 'Aerodynamic hipped roof anchored with continuous hurricane tie-down straps',
        materialNote: 'Engineered wood trusses + impact-rated coastal glazing',
        explodeOffset: [0, 3.5, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [15.5, 10, 15.5], target: [0, 3.2, 0] },
      elevation: { label: 'Flood Elevation', position: [0, 4.2, 19], target: [0, 3.2, 0] },
      plan: { label: 'Top Plan', position: [0.01, 22, 0.01], target: [0, 2, 0] },
      detail: { label: 'Stilt Bracing', position: [7, 4.5, 7], target: [0, 2.2, 2.5] },
    },
  },
  home_duplex: {
    id: 'home_duplex',
    name: 'Two-Story Urban Brick Duplex',
    subtitle: 'Concrete podium garage, acoustic masonry party wall, two-story structural bays, and cantilevered balcony',
    spanMeters: 15,
    maxLoadKn: 4800,
    safetyFactor: 2.75,
    parts: [
      {
        key: 'podium_base',
        label: 'Concrete Podium & Garage Slab',
        role: 'Transfers two-story duplex loads across compact urban infill lot',
        materialNote: 'Reinforced concrete perimeter stem walls + slab-on-grade',
        explodeOffset: [0, -1.4, 0],
      },
      {
        key: 'party_wall',
        label: 'Acoustic Masonry Party Wall',
        role: 'Central fire-rated shear wall separating twin duplex residences',
        materialNote: 'Core-filled structural brick masonry with bond beams',
        explodeOffset: [0, 1.2, 0],
      },
      {
        key: 'upper_frame',
        label: 'Second-Story Frame & Balcony',
        role: 'Cantilevered steel-concrete balcony and twin upper residential bays',
        materialNote: 'Steel transfer lintels + thermally broken balcony slab',
        explodeOffset: [0, 2.4, 0],
      },
      {
        key: 'duplex_roof',
        label: 'Parapet Roof & Glazed Bays',
        role: 'Dual-unit flat parapet roof with recessed courtyard clerestory glazing',
        materialNote: 'Steel roof joists + architectural terracotta parapet coping',
        explodeOffset: [0, 3.8, 0],
      },
    ],
    cameraPresets: {
      isometric: { label: '3/4 Vista', position: [16, 10.5, 16], target: [0, 3.0, 0] },
      elevation: { label: 'Street Facade', position: [0, 4.2, 19], target: [0, 3.0, 0] },
      plan: { label: 'Top Plan', position: [0.01, 22, 0.01], target: [0, 2, 0] },
      detail: { label: 'Balcony Cantilever', position: [7.5, 5.5, 7.5], target: [2, 3.4, 2] },
    },
  },
};

export const FINISH_PALETTES: Record<
  FinishId,
  {
    label: string;
    concreteHex: number;
    steelHex: number;
    accentHex: number;
    timberHex: number;
  }
> = {
  architectural_concrete: {
    label: 'Architectural Concrete',
    concreteHex: 0xc9c6be,
    steelHex: 0x354652,
    accentHex: 0x1d5c63,
    timberHex: 0x8f6b47,
  },
  weathered_steel: {
    label: 'Corten & Slate',
    concreteHex: 0xb9b4ab,
    steelHex: 0x7c432c,
    accentHex: 0x264b52,
    timberHex: 0x6f553b,
  },
  warm_timber: {
    label: 'Hybrid Mass Timber',
    concreteHex: 0xd1cdc4,
    steelHex: 0x2b363f,
    accentHex: 0x2f6b4f,
    timberHex: 0xa67c52,
  },
};

export interface StructuralLoadEstimate {
  effectiveSafetyFactor: number;
  midspanDeflectionMm: number;
  allowableDeflectionMm: number;
  utilizationPct: number;
  status: 'OPTIMAL' | 'ADVISORY' | 'CRITICAL';
}

export function computeStructuralMetrics(
  structureId: StructureId,
  loadRatio: number
): StructuralLoadEstimate {
  const clamped = Math.min(Math.max(loadRatio, 0.2), 2.0);
  const spec = STRUCTURE_SPECS[structureId] ?? STRUCTURE_SPECS.cable_bridge;
  const effectiveSafetyFactor = Math.round((spec.safetyFactor / clamped) * 100) / 100;
  const baseDeflection =
    structureId === 'cable_bridge'
      ? 28
      : structureId === 'steel_truss'
        ? 22
        : structureId === 'flyover_interchange'
          ? 16
          : structureId === 'metro_viaduct'
            ? 12
            : structureId === 'diagrid_tower'
              ? 18
              : structureId === 'moment_frame'
                ? 11
                : structureId === 'mass_timber'
                  ? 14
                  : structureId === 'home_cantilever'
                    ? 9
                    : structureId === 'home_coastal'
                      ? 6
                      : structureId === 'home_duplex'
                        ? 5
                        : structureId === 'marine_berth'
                          ? 4
                          : structureId === 'water_clarifier'
                            ? 3
                            : structureId === 'tunnel_bore'
                              ? 5
                              : structureId === 'reservoir_dam'
                                ? 3
                                : structureId === 'deep_piles'
                                  ? 2
                                  : 4;
  const midspanDeflectionMm = Math.round(baseDeflection * clamped * 10) / 10;
  // Standard L/360 serviceability deflection limit converted to mm (floor 15mm for compact foundations)
  const allowableDeflectionMm = Math.max(
    15,
    Math.round(((spec.spanMeters * 1000) / 360) * 10) / 10
  );
  const utilizationPct = Math.min(
    160,
    Math.round(((1 / effectiveSafetyFactor) * 100) * 10) / 10
  );

  let status: StructuralLoadEstimate['status'] = 'OPTIMAL';
  if (effectiveSafetyFactor < 1.35) {
    status = 'CRITICAL';
  } else if (effectiveSafetyFactor < 1.8) {
    status = 'ADVISORY';
  }

  return {
    effectiveSafetyFactor,
    midspanDeflectionMm,
    allowableDeflectionMm,
    utilizationPct,
    status,
  };
}

export function computeExplodedOffset(
  baseOffset: [number, number, number],
  explodeFactor: number
): [number, number, number] {
  const f = Math.min(Math.max(explodeFactor, 0), 1);
  return [baseOffset[0] * f, baseOffset[1] * f, baseOffset[2] * f];
}
