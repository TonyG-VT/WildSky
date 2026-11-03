// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's captions. The caption of the voice line
// playing, from the kit's caption texts (world.json lines, from kit/assets/lines.json or its placeholder), in
// the one style audio.captions.style gives (mock.css #caption); none while a line is paused, and none at all
// with ?captions=hide. The caption-style fault is marked FAULT where it acts. Not an example of good work: it
// exists so the harness has a build to prove itself on.

export function createCaptions(el, world, { hidden, faults }) {
  if (faults.has('caption-style')) el.style.fontSize = '24px'; // FAULT caption-style: captions at 24 CSS px
  return {
    /** Shows the caption of line ({ id, variant, paused } or null) in this frame. */
    show(line) {
      const playing = line && !line.paused ? line : null;
      const text = playing && !hidden ? world.lines[playing.id]?.variants?.[playing.variant - 1]?.caption ?? null : null;
      if (text) {
        if (el.textContent !== text) el.textContent = text;
        el.hidden = false;
      } else {
        el.hidden = true;
        if (el.textContent) el.textContent = '';
      }
    },
  };
}
