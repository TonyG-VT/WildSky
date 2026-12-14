# Hopper on the lower pad

From the repository root with Node 22 on the path, use the crew kit to build and install the model into a fresh work directory. See `tools/art/gearling-crew/README.md`. Keep generated files outside git. For the still with the child, put the library's dressed rig in a sibling directory named `stage`. Here `WORK` holds the absolute path to the installed build.

```sh
p=engine-tests/gearlings/hopper-proof
node --test "$p/geometry.test.mjs"
node "$p/measure.mjs" "$WORK/model" > "$WORK/measure.json"
mkdir -p "$WORK/../stage"
/Users/tony.guillaro/.local/bin/library use char-child-outfit "$WORK/../stage"
node "$p/jump.mjs" "$WORK"
zsh tools/art/gearling-crew/run/gate.zsh hopper "$WORK" deliver jump
```

Omit the directory argument to measure the committed web model. Compare the two JSON results byte for byte. A failed fold or a pad intersection stops measurement. The pier has its own result, including the written stop below. The proof never changes the game or its routes.

## The pier return stops here

The board gap spans 1.40 m from x 19.30 to 20.70 at z 12 to 14. The stand-in surfaces use `sizes.way_in` and `spots` from `art/3d/greybox/layout.json`. Each crate is a separate 0.60 m rise from the landing or previous crate.

| Surface | X range in metres | Top in metres |
| --- | --- | --- |
| way.crate-1 | 14.7 to 15.9 | 0.60 |
| way.crate-2 | 13.5 to 14.7 | 1.20 |
| way.crate-3 | 12.3 to 13.5 | 1.80 |

| Clip | Air frames at 30 fps | Speed in m/s | Air carry in m | Rise in m |
| --- | ---: | ---: | ---: | ---: |
| jump | 18 | none | 0 | 0.4415 |
| hop | 7 | 0.25 | 0.0583 | 0.0668 |
| follow | 8 | 0.35 | 0.0933 | 0.0872 |
| lap | 5 | 0.35 | 0.0583 | 0.0341 |

Multiply ground speed by flight frames divided by 30. The turns stay in place. Even giving the leading edge of the mesh the very lip at launch, its nearest point on any sampled frame reaches only x 20.572. At the top of the highest jump, the lowest foot is still about 0.103 m below a crate step. No existing clip clears the gap or any step. The barrel remains on the pier. Review putting it on the town side before using this route. The boy jumps independently.

## What the pad proof measures

The same web GLB supplies the geometry and the film. The test page evaluates the original jump keys at 30 fps. The file check also samples the intervals at 120 Hz. Group vertices by strongest joint and measure the lowest point of each of the four brass feet. For the folded front at the final fold key, exclude glass, eyes and lids from the second reading, keeping the mounts. Independently check the declared and measured sides, floor and top within 2 mm.

The launch floor is y 0. The first lower pad is centred on the same vertical axis. The fixture keeps its rim at y 0.40, neighbouring centres 0.64 m apart and the upper row at y 1.20. A fixed solid board in this path would intersect the rising body. Two halves of the test surface slide underneath horizontally after the feet clear the opening. They neither lift nor propel the character. This only demonstrates the vertical reach and landing, leaving the real approach and pad construction open.

The baked jump returns to its starting floor. On descent, once the first foot touches the higher surface, the parent follows that support by cancelling any further penetration. There is no horizontal displacement. The ground correction applies only at contact, including the tiny rounding errors at takeoff. The engine check compares every drawn sole to the decoded file within 0.1 mm and records support offsets, clearances and contacts in `WORK/media/jump-engine.json`.

The separate scale stills use the clothed boy at his original scale with his arms lowered in the engine. The outfit's texture loader and pose controller run on the original library copy. The still of the folded block is separate from the jump film.
