# Take it apart: from a thing to its mechanisms

**Read this when:** you start any work, before the plan; a thing has no kit of its own; a piece looks stuck on or dead.

The skill holds mechanisms, not subjects: what stands, hangs, flows, breaks, walks, shines. You decide what to build with
them. §2: what makes it good. §3: what went wrong in twenty works.

## 1. The method

**1. Say what it does, without its name.** One sentence, a verb for every piece: "Forty arms lie in a half circle; one
swings up, strikes, falls back; the sheet behind it moves on by a step." If it needs the name, look again. The verbs are the
mechanisms: swings is a part on a clock, strikes a touch that leaves a mark and a sound, moves on a carrier with stops.

**2. Decide three things first.** *The mass*: what one sees from across the room, filled with black. It takes 10 to 25 % of
the frame by its outline, the strongest edge and the most detail; all else gives up a step of both. *The mover*: one thing
that moves, what starts it, who answers. *The smallest thing that must read*: its floor sets the frame's size (an eye 1 px,
a gap 2, a pattern cell 3, a person 14).

**3. Cut it, then ask five questions of every piece.** Cut where something else holds a piece or moves it: an arm turns on a
pivot, the chain at its tip hangs from what moves. What sits on a piece and moves with it is its material. Bold words are
rows of SKILL.md, Pick a kit.

| ask | the answers and where they lead |
|---|---|
| What is it? | one side to see, flat, tilted or round: shape, form, material (`primitives.md` §3) · a volume one sees turn: **solids** · lines that fork: **branches** · lines or a sheet that give way: **threads** · a soft mass: **lobes** · the skin of a liquid: **media** · loose stuff: **cells** · what breaks: **pieces** · masses on joints: **bodies** |
| How many? | many that stay: **sowing** · that move and keep apart: **members** · that live a moment: **marks** |
| What holds it? | the ground: a contact line, a shade · a point above, or two: **threads** · something that moves: it rides on a **carrier** or on a point of another piece · nothing: it drifts in a **field** |
| What moves it? | a hand or a timetable: the **clock**, and **parts** that turn, bend or change their picture · air, a blow, a current: one **field** · what holds it: it follows, late · itself: a gait (**bodies**) |
| What does it give? | light: **lamps** · shade: cast and contact · its picture: a **mirror** · touches: dust, a splash, a sound, an answer |

Two answers to "what moves it": one carries, the other rides on it. No answer to "what holds it": it will float.

**4. Join the pieces.** What one kit hands out (its card says what) another takes, in seven forms (`ref.mjs api
core/plugs`):

| | what it is | for instance |
|---|---|---|
| `path` | a place and a turn at second t | a lamp on a point of a rope, a hand on the lever it pulls |
| `places` | x, y, size, turn of many | fruit at the ends of branches |
| `push` | which way light things are carried | one gust through grass, flag and smoke |
| `ground` | what is solid, where its top is | feet on a slope, sparks on a table |
| `level` | 0 to 1 at second t | a needle on its dial |
| `look` | how one of many is drawn | a flock of paper planes |
| `touches` | what landed, where, how hard | dust, a note, a turned head |

One key light, one wind, one ground, one clock a picture: never answer a question twice.

**5. Write one row per piece, before any code**: its call (the card of its bold word: `ref.mjs api <call>`), then numbers, in shares
of the whole thing's height: its size, where it is held, how far it moves (its widest pose fits the frame); a period that fits its
weight (what hangs 1 m swings in 2 s, 4 m in 4 s; heavy things start and stop slowly); who starts after whom, in frames. "Arm: .3
long, .02 thick, pivot at its foot; 80 degrees in 4 frames, back in 10; the sheet moves 2 frames later." A row you cannot fill is
a decision you have not made. Presets are ready numbers: take, change or ignore them (`ref.mjs rows`).

**6. Look at it in black.** All masses in one dark tone, moving. What is it, what does it do? Mend that before colour.

**When nothing fits**, in this order: join two mechanisms · give a kit a function of your own (a `look`, a path, a field, a
shape) · start from the example with the same mechanisms, whatever it shows (`new-project.mjs --example`) · show it another
way (cut open, from above, at rest) and say so. A painter or kit of your own: `primitives.md` §11.

## 2. What makes it look good

1. The black shape names the thing, and what it does.
2. A big mass has one lit side and one calm shade side; the step between them bends with the form.
3. Things stand: a contact line under each, a shadow that shows who casts it.
4. Big, middle, small; clumps and gaps. At least a third of the frame is quiet.
5. Few materials, each with marks of its own size and direction.
6. Light has a source, a colour and a place where it lands: surfaces first, the air only where dust, snow or spray hang in it.
7. What follows starts later than what leads; most of the frame rests.

## 3. Mistakes we made

| it looks like | because | do |
|---|---|---|
| one sees the window, not who stands in it | all is drawn equally loud | squint (`preview.mjs --squint`); what beats the hero loses a step of light and detail |
| nothing happens | every mover loops by itself | one event a loop one can name: build-up, peak, three answers within half a second, rest; the peak changes 3 × the median |
| a blow without weight | it starts and stops at once, the feet stay | wind up, strike in one frame, hold 3; heel, knee, hip and ground answer |
| sticks for limbs, a board for a body | no joint shows in the outline | thick, thin, knob; arms clear of the body |
| boulders for smoke or cloud | many equal lumps, each with a lit side and a dark rim | few large lumps, one lit side, the rest in two tones; steam opens into holes, dust is torn above and trails a skirt |
| brown paper round a lamp, a grey wedge for a beam | a pale veil over the night | flat steps of the lamp's own ramp, richer in colour than the dark, brightest at the lamp |
| rings in a glow, camouflage on rock | too few dark tones in the palette | `tone.mjs fit` once the light stands |
| a round pool from a square window | a lamp stands in for an opening | the opening's own shape on floor and wall (`cookie`) |
| light from nowhere, a dark stone by the fire | a lamp's place or range | lamp by lamp: what is near and faces it is lit, no more |
| lamps that pop | a threshold in the code, or more lamps than the budget | a level that swells over 5 frames; one lamp for a group |
| a carpet of leaves, flakes, ants | one size, one gap | half as many, three sizes, floor round each |
| speckle on every wall | marks under 2 px, a tone per stone | patches of 5 to 15 px, joints only where light falls |
| a painted wall for water, a pane of glass for a fall | ruled bands, level dashes, one width | borders that wander, streaks that go with the flow; a fall rounds its lip, widens, breaks into clusters |
| it hovers | no contact line, or the ground changes tone at its foot | contact shade; the ground runs on behind it |
| cut off where it goes behind | front and back share their tones | the nearer darker, cooler, with a thin lit edge |
| a hole reads as a post | it is lighter than the wall round it | darkest at its sides, daylight gone after 15 px |
| stuck on | an outline on the people only | one outline rule for all |
| the last work again | side view, one level line, orange on teal, dark corners | another angle or hour, a third hue |
| a detail is missing | painted farther than what carries it, so dropped in silence | its support's z, or nearer |
| an option does nothing | another one decides, or it never reaches those px (a misspelt one throws) | set it absurdly high once; `preview.mjs --probe x,y` |
| the checks pass, the picture is wrong | they measure numbers | look at 1×, at 4× and beside the seam |
