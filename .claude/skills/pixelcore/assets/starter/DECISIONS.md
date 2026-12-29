# Decisions

One page, written before any code: the frame spec of SKILL.md, with numbers.
Replace each line; delete what does not apply. Keep the user's own brief in its own file: this page is your reading
of it. Places are shares of the frame, sizes shares of its shorter side (or px with the frame they are for).

- **Deliverable:** first the kind, ONE word (still, loop, film, game, character, ui; a poster is a still, a sheet is
  a character): the scripts read it. Then: format (game, still, poster, loop, film, UI screen, character), length,
  files to hand over.
- **Budget:** the minutes the user named; none named: the skill's own, 45 (still, character, UI screen) or 90 (loop, film,
  small game), which two look rounds without a gain end sooner. First working version by ~35–45 %, look rounds until 80 %
  (process.md §1).
- **Frame:** W×H and why (the smallest thing that must read: its px and its share of the shorter side); output
  scale; the camera (locked or scrolling, its path) and the view.
- **Opening view:** a game, or any scene larger than the frame: what the first view holds (the hero and every
  subject the brief names) and the plan's `start`. Delete for a one-frame scene.
- **Input:** what the user brought (words, a picture, a sketch, a screenshot, nothing), what each is the authority
  for, what is dropped as accident. The subject in one sentence.
- **Hero:** who or what the eye goes to first: `<name>, <share of the frame>, <lighter | darker | warmer> than what is
  behind it` (10–25 % is usual), and `hero: true` on its row of the page's `boxes()`: `preview.mjs --squint` says whether
  it wins. A picture may have none: `none, <what the eye does first>`.
- **Planes:** per plane: what is on it, its value range, haze share and detail; which plane holds the darkest dark
  and which the lightest light.
- **Edges:** how the picture ends (scenes.md §8.10): open and calm, or closed ONE way on one side: a mass the frame cuts, something from
  above, nearer ground, a path that leads in, a pale veil, a shadow that falls in. Write `dark corners` only when the user asked for them.
- **Shapes:** the 6–20 masses as boxes or outlines in shares of the frame; the edge treatment; which ones recur.
- **Forms:** per mass: flat, plane (pitch, yaw, horizon), round or relief; ridged or faceted on top.
- **Materials:** per mass: its ramp; its repeating unit, the unit's size as a share of the shorter side and its
  direction; how it answers light (receive, gloss, translucent, reflective, unlit); what it casts.
- **Light:** where the key light comes from (azimuth, elevation, behind the scene or not, colour); fill near and far;
  each lamp and what it lands on; air; reflections; contact shade. What glows, what is dark.
- **Motion:** a still: none (write `none: still`). Otherwise what moves, loop length or tick rules: per plane at
  least one mover, as thing → operator → driver → period and amplitude; actors entering and leaving.
- **Calls:** for every thing that moves, flows, hangs, burns, glows, mirrors or comes in numbers: the row of SKILL.md, "Pick a
  kit", that does it, as `<thing> → <call>`. Open its card (`ref.mjs api <call>`) before you write a line for it. Your own drawing
  is for what makes this subject itself: its outline, its face, its buildings. A mover drawn by hand all the same:
  `<thing> → by hand: <the card you opened, what it could not do>`, a `;` between two (a round reads it when no kit moves anything).
- **Event:** a loop or a film: the one thing that happens, as `<what>, <where>, <second>`, and the three things or more
  that feel it, each a little later than the last; then rest (`event` in the plan, `life.cue` on the page). `none, <why>`
  for a picture meant to be still: then `"event": false` in the plan, and `round.mjs --tick event --na "<why>"` once it is measured.
- **Palette:** the ramps (dark → light) and where each is used, the mixed ramps the light needs, the count (≤ 256),
  the accent colour and how rare it is. **Why this one, and not orange and blue?** What in the subject, its hour, its weather or its
  material gives these hues (`tone.mjs start "<subject, hour>"` draws three unlike ones to choose from).
- **Outline:** one rule for people, animals, props and letters: none, each its own darkest step, or one ink (`setStyle({ outline })`).
- **Sound:** synth placeholders or files; what plays when.
- **Anchor:** `none`, a gallery name (`round.mjs --anchors`) or the path of an image, and nothing else first. With
  `none` a look round judges the frame against this page and the plan. The user's picture, or the plan made from it
  or from the brief (`refkit.mjs plan`), is the target; name a second image only for the one property you need from
  it, box-resized to the internal size.
- **A character or a model sheet** has these four lines in place of Planes to Light (delete them otherwise):
  **Views:** which views, in order, and what each must show (front: both eyes, both legs, the feet; back: no face).
  **Cells:** columns × rows, the figure's height in px, what each row holds.
  **Parts:** the body plan and each part: its size against one unit, its ramp, what lies in front of what.
  **Loops:** each cycle: its length in frames, the strides or beats in it, what moves by how many px.
- **Regions to check:** 3–8 named regions of the frame and what each must read as (its material, its edge direction,
  its shade share).
- **Out of scope:** what this build will not do or copy.
