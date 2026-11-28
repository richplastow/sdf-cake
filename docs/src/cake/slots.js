/**
 * @fileoverview
 * The fixed lengths of the arrays the resolver fills and the field's GLSL
 * loops over, which templates them in, and the count of layer slots a cake
 * uses, which those loops stop at.
 */

// The most countable decorations a cake can hold: the length of every slot
// array the decorations' uniforms take. No recipe's countable total may
// pass it.
export const DECORATION_SLOTS = 16;
// The most layers a cake can hold.
export const LAYER_SLOTS = 6;

/** #### Counts the layer slots in use, up to the highest of height above 0
 * - A slot of height 0 below a taller one still counts, as the loops that
 *   stop at the count must reach the taller slot.
 * @param layers The layers, in slot order, each with a `heightMeters` in
 * metres.
 * @returns One more than the highest slot of height above 0, or 0 for none.
 */
export const layerCountOf = (layers) => {
  let count = 0;
  for (let slot = 0; slot < layers.length; slot++) {
    if (layers[slot].heightMeters > 0) count = slot + 1;
  }
  return count;
};
