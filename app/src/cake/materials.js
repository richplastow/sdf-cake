// The jam's translucency, unitless: half the light from the part beneath
// shows through it.
const JAM_TRANSLUCENCY = 0.5;

// The honey's translucency, unitless: more of the part beneath shows
// through it than through the jam.
const HONEY_TRANSLUCENCY = 0.65;

// The light crust of an everyday baked layer, unitless, on the scale of a
// material's `crust`: a subtle hint of browning at its outer surface.
const LIGHT_CRUST = 0.4;

// The Artemis offering's scorch: a hint of occasional blotches, spread
// evenly over every surface, as the moon's are.
const ARTEMIS_SCORCH = 0.6;
const ARTEMIS_SCORCH_CLUSTERING = 0;
const ARTEMIS_SCORCH_COVERAGE = 0.3;
const ARTEMIS_SCORCH_SCALE = 1.5;

// The pits of the stone and earthenware plates: the hole strength, 0 to 1,
// and the hole cell, in metres, that src/sdf/plate.js cuts from its field,
// so the pits are under a millimetre across.
const STONE_HOLE_CELL_METERS = 0.003;
const STONE_HOLE_STRENGTH = 0.25;

// The pits of the worn metal plates, a faint sponge in the shading only (a
// bump, so the silhouette stays smooth): the hole strength, 0 to 1, the
// share of SPONGE_DEPTH_METERS in src/sdf/plate.js the deepest pits reach,
// 0 for none; and the hole cell, in metres, the size of the pits' noise.
const COPPER_HOLE_STRENGTH = 0.05;
const GOLD_HOLE_STRENGTH = 0.03;
const METAL_HOLE_CELL_METERS = 0.001;

// The earthenware plate's beige, as an sRGB `#rrggbb` colour, which its
// brown mottles towards.
const EARTHENWARE_BEIGE_COLOR = "#d4c2a0";

// The patina a worn metal plate wears: sRGB `#rrggbb` colours, verdigris on
// the copper, a dull brownish tarnish on the gold; how much of the plate it
// covers, as the noise threshold it passes, 0 to 1, higher covering more,
// and how softly its edge fades, in noise units. The copper has only a few
// strong patches, with faint wisps over the rest; the gold more patches,
// with a blurrier edge, and no wisps. A worn metal's `wear`, 0 to 1, is how
// far it is worn beyond the gold: more scratches and dents, in smaller
// clumps, and wisps of patina.
const COPPER_PATINA_COLOR = "#3f7a6a";
const COPPER_PATINA_COVERAGE = 0.17;
const COPPER_PATINA_SOFTNESS = 0.06;
const COPPER_WEAR = 1;
const GOLD_PATINA_COLOR = "#8a7a4e";
const GOLD_PATINA_COVERAGE = 0.25;
const GOLD_PATINA_SOFTNESS = 0.15;
const GOLD_WEAR = 0;

// The rise of a soft layer, unitless, on the scale of a material's `rise`:
// a cream or jam levels up over the sag of the sponge beneath it.
const SOFT_RISE = 0.5;

// The palette every recipe names its materials from, first guesses to tune
// by eye. Each entry gives a colour as an sRGB `#rrggbb` string, a
// roughness as Three.js's physical shading takes it, 0 to 1, a metalness,
// 0 for all but metals, and the crumb's hole strength, 0 to 1, and hole
// cell in metres, which src/sdf/crumb.js reads. A layer's material may give
// a `translucency`, 0 to 1, which lets the part beneath show through it as
// a translucent topping's does; it defaults to 0, opaque. A layer's material
// whose `holeFill` is true fills its holes with chocolate rather than
// cutting them, as src/sdf/crumb.js colours it, and one with a `crust`, 0
// to 1, browns that far near its outer surface, as a baked crust, its
// colour desaturated by an optional `crustSaturation`, 0 grey to 1 full,
// and marked in patches by an optional `scorch`, 0 to 1, as a pan scorches:
// `scorchClustering`, 0 even to 1 gathered in the middle, the default,
// places them, `scorchScale` scales the patches, `scorchCoverage`, about 0
// to 0.4, spreads them, `scorchSeed`, any whole number, picks another
// pattern, and `scorchVariety`, 0 to 1, ranges their colour between muted
// brown and grey. A layer's material may give a `rise`, -1 to 1, how far
// its top sags, below 0, or domes, above 0, with the cake's `wonky`, as
// src/cake/wonky.js shapes it, and `soft`, true for a filling that is set
// off its sponge and oozes past it; left out, they are 0 and false. A
// layer's or topping's material may give a `rimMagenta`, 0 to 1, which
// filters the back light and the sheen it catches towards magenta, as the
// shader's RIM_MAGENTA_FILTER sets out; left out, it is 0, unfiltered. A
// plate's or topping's material may give a `reflectionFadeMeters`, the
// distance, in metres, over which the reflection the shader marches from
// it falls to 1/e, a shorter fade standing in for a rougher surface's blur
// as well as a dimmer one; left out, or 0, it does not reflect, and a
// layer's or decoration's material never does. A plate's material may give
// a `texture`, `"earthenware"`, `"stone"` or `"wornMetal"`, which
// src/sdf/plate.js draws over its colour and roughness, as
// src/cake/resolve.js numbers it; left out, the plate is plain. A stone or
// earthenware plate's `holeStrength` and `holeCellMeters` cut its pits. A
// second `accentColor`, an sRGB `#rrggbb` string, is the
// beige an `"earthenware"` plate mottles towards and the patina a
// `"wornMetal"` one wears; a `"wornMetal"` one also gives its
// `patinaCoverage`, 0 to 1, the noise threshold the patina passes, higher
// covering more, its `patinaSoftness`, in noise units, how softly its
// edge fades, and its `wear`, 0 to 1, as above. A worn metal's
// `holeStrength` and `holeCellMeters` cut a faint sponge of pits.
export const MATERIALS = {
  sponge: {
    color: "#eed59a",
    roughness: 0.8,
    metalness: 0,
    holeStrength: 0.7,
    holeCellMeters: 0.0025,
    crust: LIGHT_CRUST,
    rise: -0.5,
  },
  chocolateSponge: {
    color: "#5a3a22",
    roughness: 0.9,
    metalness: 0,
    holeStrength: 1,
    holeCellMeters: 0.004,
    crust: LIGHT_CRUST,
    rise: -0.5,
  },
  fruitCake: {
    color: "#4a2c14",
    roughness: 0.9,
    metalness: 0,
    holeStrength: 0.6,
    holeCellMeters: 0.003,
    crust: LIGHT_CRUST,
    rise: -0.2,
  },
  jam: {
    color: "#a8182e",
    roughness: 0.3,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    translucency: JAM_TRANSLUCENCY,
    rise: SOFT_RISE,
    soft: true,
  },
  honey: {
    color: "#c98a1b",
    roughness: 0.15,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    translucency: HONEY_TRANSLUCENCY,
    rise: SOFT_RISE,
    soft: true,
  },
  flatbread: {
    color: "#c4b29c",
    roughness: 0.85,
    metalness: 0,
    holeStrength: 0.15,
    holeCellMeters: 0.003,
    crust: LIGHT_CRUST,
    // The pancake's scorch, at half its patch size for this smaller bread;
    // each of the honey cake's two breads takes its own pattern by its
    // slot.
    scorch: 0.75,
    scorchCoverage: 0.45,
    scorchScale: 1,
    scorchSeed: 0,
    scorchVariety: 1,
    rise: 0.6,
  },
  moonSponge: {
    color: "#eceef3",
    roughness: 0.85,
    metalness: 0,
    holeStrength: 0.15,
    holeCellMeters: 0.003,
    crust: LIGHT_CRUST,
    scorch: ARTEMIS_SCORCH,
    scorchClustering: ARTEMIS_SCORCH_CLUSTERING,
    scorchCoverage: ARTEMIS_SCORCH_COVERAGE,
    scorchScale: ARTEMIS_SCORCH_SCALE,
    rise: 0,
  },
  greyMoonSponge: {
    color: "#c3c6cc",
    roughness: 0.85,
    metalness: 0,
    holeStrength: 0.15,
    holeCellMeters: 0.003,
    crust: LIGHT_CRUST,
    scorch: ARTEMIS_SCORCH,
    scorchClustering: ARTEMIS_SCORCH_CLUSTERING,
    scorchCoverage: ARTEMIS_SCORCH_COVERAGE,
    scorchScale: ARTEMIS_SCORCH_SCALE,
    rise: 0,
  },
  silverIcing: {
    color: "#e4e7ed",
    roughness: 0.25,
    metalness: 0.4,
    holeStrength: 0,
    holeCellMeters: 0,
    reflectionFadeMeters: 0.03,
  },
  sacherSponge: {
    color: "#4a2c1a",
    roughness: 0.9,
    metalness: 0,
    holeStrength: 0.6,
    holeCellMeters: 0.003,
    crust: LIGHT_CRUST,
    rise: -0.3,
  },
  apricotJam: {
    color: "#d9821e",
    roughness: 0.3,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    translucency: JAM_TRANSLUCENCY,
    rise: SOFT_RISE,
    soft: true,
  },
  sacherGlaze: {
    color: "#2a160c",
    roughness: 0.12,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
  },
  formigueiroSponge: {
    color: "#d9a548",
    roughness: 0.9,
    metalness: 0,
    holeStrength: 1,
    holeCellMeters: 0.004,
    holeFill: true,
    crust: LIGHT_CRUST,
    rise: -0.3,
  },
  brigadeiroGlaze: {
    color: "#3a2010",
    roughness: 0.15,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
  },
  pandanSponge: {
    color: "#7cc35a",
    roughness: 0.9,
    metalness: 0,
    holeStrength: 1,
    holeCellMeters: 0.003,
    crust: 0.875,
    rise: -0.4,
  },
  pancake: {
    color: "#f0d9a0",
    roughness: 0.8,
    metalness: 0,
    holeStrength: 0.3,
    holeCellMeters: 0.002,
    crust: 0.5,
    crustSaturation: 0.5,
    scorch: 0.75,
    scorchCoverage: 0.45,
    scorchScale: 2,
    // Change to any other whole number to try another pattern.
    scorchSeed: 0,
    scorchVariety: 4,
    rise: 1,
  },
  cream: {
    color: "#fff4e0",
    roughness: 0.6,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    rise: SOFT_RISE,
    soft: true,
  },
  ganache: {
    color: "#3b2314",
    roughness: 0.25,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    reflectionFadeMeters: 0.03,
    rise: SOFT_RISE,
    soft: true,
  },
  darkGanache: {
    color: "#24140b",
    roughness: 0.25,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    rise: SOFT_RISE,
    soft: true,
  },
  berryCoulis: {
    color: "#6e0b1f",
    roughness: 0.15,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
  },
  custard: {
    color: "#f4c842",
    roughness: 0.5,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    rise: 0.3,
  },
  pastry: {
    color: "#d9a861",
    roughness: 0.85,
    metalness: 0,
    holeStrength: 0.3,
    holeCellMeters: 0.002,
    crust: LIGHT_CRUST,
    rise: 0.2,
  },
  biscuit: {
    color: "#b88a4a",
    roughness: 0.95,
    metalness: 0,
    holeStrength: 0.5,
    holeCellMeters: 0.002,
    crust: LIGHT_CRUST,
    rise: 0,
  },
  cheesecake: {
    // A cool cream: #f5e6c8 times the old pale blue fill's sky over the
    // neutral one, so the filling keeps the colour it had under that sky.
    color: "#ece7d2",
    roughness: 0.7,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    rise: -0.4,
  },
  strawberryIcing: {
    color: "#f2a1bb",
    roughness: 0.35,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    rimMagenta: 1,
  },
  marzipan: {
    color: "#f0d98a",
    roughness: 0.5,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
  },
  china: {
    color: "#f7f3ea",
    roughness: 0.15,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    reflectionFadeMeters: 0.16,
  },
  paper: {
    color: "#f2efe6",
    roughness: 0.9,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
  },
  lightBluePaper: {
    color: "#9ec8ec",
    roughness: 0.9,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
  },
  redChina: {
    color: "#c62b2b",
    roughness: 0.15,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    reflectionFadeMeters: 0.08,
  },
  foil: {
    color: "#c9c9cc",
    roughness: 0.3,
    metalness: 1,
    holeStrength: 0,
    holeCellMeters: 0,
    reflectionFadeMeters: 0.3,
  },
  brushedGold: {
    color: "#d4b36a",
    roughness: 0.45,
    metalness: 1,
    holeStrength: GOLD_HOLE_STRENGTH,
    holeCellMeters: METAL_HOLE_CELL_METERS,
    reflectionFadeMeters: 0.12,
    texture: "wornMetal",
    accentColor: GOLD_PATINA_COLOR,
    patinaCoverage: GOLD_PATINA_COVERAGE,
    patinaSoftness: GOLD_PATINA_SOFTNESS,
    wear: GOLD_WEAR,
  },
  brazilYellowChina: {
    color: "#fedd00",
    roughness: 0.15,
    metalness: 0,
    holeStrength: 0,
    holeCellMeters: 0,
    reflectionFadeMeters: 0.08,
  },
  stone: {
    color: "#8c8b87",
    roughness: 0.95,
    metalness: 0,
    holeStrength: STONE_HOLE_STRENGTH,
    holeCellMeters: STONE_HOLE_CELL_METERS,
    texture: "stone",
  },
  earthenware: {
    color: "#9d8372",
    roughness: 0.9,
    metalness: 0,
    holeStrength: STONE_HOLE_STRENGTH,
    holeCellMeters: STONE_HOLE_CELL_METERS,
    texture: "earthenware",
    accentColor: EARTHENWARE_BEIGE_COLOR,
  },
  brushedCopper: {
    color: "#c07a4a",
    roughness: 0.45,
    metalness: 1,
    holeStrength: COPPER_HOLE_STRENGTH,
    holeCellMeters: METAL_HOLE_CELL_METERS,
    reflectionFadeMeters: 0.12,
    texture: "wornMetal",
    accentColor: COPPER_PATINA_COLOR,
    patinaCoverage: COPPER_PATINA_COVERAGE,
    patinaSoftness: COPPER_PATINA_SOFTNESS,
    wear: COPPER_WEAR,
  },
};
