// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL (LevelId 'terminal') — the level record `layout.terminal`
// (pure data, world metres in the layout's grid frame). A fictional "terminal city" of the Sorakado chain: an immense steel-and-glass
// train hall over open platforms, two building masses along it (the north and south gate buildings), bridge plazas spanning the hall
// above the visible tracks (the Gate Bridge, the Clock Plaza with the Bell Clock, the Sky Walk) and, on the north building's roofs, a
// Japanese stone garden, a rose-and-rill terrace and a rooftop farm. Runtime systems (world/terminal*) read this record; every field
// is additive (a later layout version may add fields, never repurpose one).

/** One storey of the terminal (layout.levels index === level). */
export interface TerminalStorey {
  level: number;
  /** Floor height (absolute world y). */
  baseY: number;
  /** HUD / map label ('Platforms', 'Level 2 · Clock Plaza', …). */
  label: string;
}

/** An axis-aligned world rectangle (metres). */
export interface TerminalRect { x0: number; z0: number; x1: number; z1: number }

/** The train hall: the open volume over the platforms and track beds, under the glazed canopy. */
export interface TerminalHall extends TerminalRect {
  /** Platform storey floor (0). */
  floorY: number;
  /** The canopy's springing line along the two building faces (absolute y) and its crown over the hall's centre line. */
  springY: number;
  apexY: number;
  /** World x of the two glazed gable walls that close the hall ends (the track-bed ends: the ride gates stand in them). */
  gableW: number;
  gableE: number;
}

/** A building mass beside the hall ('N' = the north gate building, 'S' = the south gate building). */
export interface TerminalMass extends TerminalRect {
  side: 'N' | 'S';
  /** Highest walkable storey of the mass (layout level). */
  top: number;
}

/** A bridge deck spanning the hall over the tracks. */
export interface TerminalBridge extends TerminalRect {
  id: 'gate' | 'plaza' | 'skywalk';
  level: number;
  /** Deck floor (absolute y). */
  y: number;
  label: string;
  /** Area ids of the deck. */
  areas: number[];
}

/** An outdoor roof terrace (open sky). */
export interface TerminalTerrace extends TerminalRect {
  id: 'garden' | 'rill' | 'farm';
  level: number;
  y: number;
  label: string;
  areas: number[];
}

/** The level record (layout.terminal). */
export interface TerminalInfo {
  /** Layout version the station was generated with (gen/terminal/layoutVersion.ts). */
  v: number;
  /** Display name ("Sorakado Terminal"; a campaign node's printed name replaces it: campaign/stationName.ts adoptStationName). */
  name: string;
  /** The terminal chain's brand on the big signage ("SORAKADO"). */
  brand: string;
  storeys: TerminalStorey[];
  hall: TerminalHall;
  masses: TerminalMass[];
  bridges: TerminalBridge[];
  terraces: TerminalTerrace[];
  /** The player's platform (platform 1, the train docks here) and every platform area id. */
  platform: number;
}
