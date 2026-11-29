import { connectBouncyButton } from "./bouncy-button.js";

/** #### Connects the tour's prompt, and gives the setter that shows one
 * - Finds the `.prompt` element index.html holds, and its parts by their
 *   `data-prompt` attribute, which names the kinds each part shows for,
 *   space-separated, and calls the handler on a click of the one Reveal
 *   button, which the `guess` and `blocked-reveal` prompts share. A click
 *   waits until the button's bounce has played.
 * - A prompt fades in and a replaced one fades out, each part's `data-state`
 *   being `showing` or `hiding`; a part leaves the layout only once its
 *   animation has finished.
 * - The setter writes to the DOM only when the prompt or the cake's name
 *   changes, so it is safe to call every frame. The three name prompts
 *   share one heading, the cake's name, each with its own note.
 * - Throws at once if the page has no `.prompt`.
 * @param handlers `onReveal`, called with no arguments on Reveal.
 * @returns `showPrompt`, which takes `"up"`, `"bite"`, `"guess"`,
 *   `"blocked-up"`, `"blocked-reveal"`, `"name"`, `"name-next"` or
 *   `"name-deeper"`, the guess flow's, `"end"` or `"end-last"`,
 *   autoplay's at the end of a presentation cake or the last one,
 *   `"next-up"`, `"next-right"`, `"back-down"`, `"back-left"` or
 *   `"back-previous"`, src/tour/path.js's hint for a blocked move, or `null`
 *   for none, and the cake's name for the name prompts.
 */
export const connectPrompt = ({ onReveal }) => {
  const prompt = document.querySelector(".prompt");
  if (prompt === null) {
    throw new Error("No prompt: .prompt");
  }
  const parts = [...prompt.querySelectorAll("[data-prompt]")];
  const cakeName = prompt.querySelector("[data-cake-name]");
  connectBouncyButton(prompt.querySelector("button"), onReveal, {
    waitsForAnimation: true,
  });
  let shownKind = null;
  let shownName = "";
  // The latest show or hide of each part, so an older hide can't end a show.
  const changeNumbers = new Map(parts.map((part) => [part, 0]));

  const show = (part) => {
    changeNumbers.set(part, changeNumbers.get(part) + 1);
    if (!part.hidden && part.dataset.state !== "hiding") return; // showing
    part.hidden = false;
    part.dataset.state = "showing";
    part.style.removeProperty("inline-size");
  };

  const hide = (part) => {
    if (part.hidden || part.dataset.state === "hiding") return;
    const number = changeNumbers.get(part) + 1;
    changeNumbers.set(part, number);
    // Out of the flow, the part would shrink to its longest word, so it
    // keeps the width it has now. The computed width is the exact, unscaled
    // one the box-sizing in use reads back, so no line of text rewraps.
    part.style.inlineSize = getComputedStyle(part).inlineSize;
    part.dataset.state = "hiding";
    // Reading the animations applies the new state's style first. None
    // running gives an empty list, which settles at once.
    Promise.allSettled(
      part.getAnimations().map((animation) => animation.finished),
    ).then(() => {
      if (number !== changeNumbers.get(part)) return; // a show took over
      part.hidden = true;
      part.removeAttribute("data-state");
      part.style.removeProperty("inline-size");
    });
  };
  return {
    showPrompt: (kind, name) => {
      if (kind !== null && kind.startsWith("name") && name !== shownName) {
        shownName = name;
        cakeName.textContent = name;
      }
      if (kind === shownKind) return;
      shownKind = kind;
      for (const part of parts) {
        if (part.dataset.prompt.split(" ").includes(kind)) show(part);
        else hide(part);
      }
    },
  };
};
