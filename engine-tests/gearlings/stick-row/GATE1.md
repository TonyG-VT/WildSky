# Gate 1: eight folded bodies

Measured on 13 December 2026 from the folded mesh, at the last time of the clip whose rig map says `ends_in: "block"` (the `fold` clip, 3.4 s on every body). The rig map box `fold.block_box_m` is not this measurement. It is written beside each body in `gate1-faces.json` as `authorBox_m`.

The crane at `198eed2` and the hook-less crawler at `3d323b2` were not opened. They are not in this pass or fail.

This report is not the final word on the arithmetic. A different reader re-adds the widths from `gate1-blind.json` before the gate is called done.

## What was measured

Whole mesh, eyes included, in the root frame. Left is −X, up is +Y, forward is +Z, and the origin is on the floor. An eye vertex is one whose strongest joint is the rig map's eye, upper lid or lower lid, or a vertex of the glass mesh. The shell, the collar and the clasps stay in the without-eyes measure. The collision mesh is left out. No body had an unskinned drawn mesh.

Rest sizes were read from the same files with no clip applied. They match the resting boxes in the plan (the flyer is 0.772 m wide at rest and 0.200 m wide folded), so this is the folded pose and not the author's box copied out.

The digger was also drawn in the lessons test page (PlayCanvas 2.24.0, WebGPU, page errors empty, 19 of 19). That page's file box and its engine box agree with each other, and with this table once both are rounded to 0.1 mm. The page's fold check is green because the mesh sits inside the author's box within 2 mm. The author's front is 1.22 mm past the mesh. The stick uses the mesh.

## Faces, whole mesh, in micrometres from the origin

1 micrometre is 0.001 mm. The target is left −100,000 µm, right +100,000 µm, floor 0, top 200,000 µm, back −100,000 µm. A miss is more than 2,000 µm (2 mm).

| Body | Passed shell | Left | Right | Floor | Top | Back | Front |
|---|---|---:|---:|---:|---:|---:|---:|
| digger (Rusty) | yes | −100,004 | 100,004 | 48 | 200,056 | −100,009 | 110,567 |
| tractor | yes | −100,003 | 99,999 | 24 | 200,019 | −99,986 | 107,605 |
| grabber | yes | −100,004 | 100,004 | −32 | 199,961 | −100,078 | 110,383 |
| rover | yes | −99,997 | 99,997 | 3 | 199,997 | −99,984 | 110,542 |
| paddleboat | yes | −99,997 | 99,997 | −65 | 199,928 | −99,995 | 109,972 |
| flyer | yes | −99,997 | 99,997 | 38 | 200,039 | −99,976 | 110,497 |
| lamp (Sunny) | no | −100,004 | 100,004 | 55 | 200,049 | −99,999 | 110,493 |
| hopper | no | −99,997 | 99,997 | 17 | 200,018 | −99,982 | 108,760 |

The largest side miss is 4 µm (0.004 mm), on the digger, the grabber and Sunny. The largest floor miss is 65 µm (0.065 mm), on the boat, below the floor. The largest top miss is 72 µm (0.072 mm), on the boat, under 200 mm. No side, floor or top misses by more than 2 mm. Zero vertices on any body sit more than 2 mm outside ±0.10 m on X, or outside 0 to 0.20 m on Y.

The side extremes are the shell (`cowl` on `*-shell`), not an eye and not a clasp hook.

## Front, past the 10 cm face

Eyes may stand proud. These millimetres are how far the front vertex is past +100,000 µm. They are not a fail by themselves.

| Body | Whole mesh | Without eyes | Author's box (not the mesh) |
|---|---:|---:|---:|
| digger | 10.567 mm | 7.060 mm | 11.8 mm |
| tractor | 7.605 mm | 4.927 mm | 7.58 mm |
| grabber | 10.383 mm | 6.877 mm | 11.8 mm |
| rover | 10.542 mm | 7.026 mm | 11.8 mm |
| paddleboat | 9.972 mm | 6.020 mm | 10.0 mm |
| flyer | 10.497 mm | 6.997 mm | 11.8 mm |
| lamp | 10.493 mm | 7.000 mm | 11.8 mm |
| hopper | 8.760 mm | 4.728 mm | 8.7 mm |

The front extreme of every whole mesh is the left eye's glass. The shell, collar included, is still 4.7 to 7.1 mm past the 10 cm face after the eyes are left out. The author's 11.8 mm is the box. The mesh does not reach it, except the tractor by 0.025 mm and the hopper by 0.060 mm.

## Widths that would touch

Width is right face minus left face, in micrometres, eyes included.

| Body | Width |
|---|---:|
| digger | 200,008 |
| tractor | 200,002 |
| grabber | 200,008 |
| rover | 199,994 |
| paddleboat | 199,994 |
| flyer | 199,994 |
| lamp | 200,008 |
| hopper | 199,994 |
| Eight together | 1,600,002 |

1,600,002 µm is 1.600002 m. That is 0.002 mm over 1.60 m. This is eight bodies, not the row of ten.

## What this gate says

No passed shell misses ±0.10 m on X by more than 2 mm. The friend-stick is not refused by this baseline. The hook and the shorter lift are not in this row, and nothing here throws them out.

Sunny's lamp and the hopper also sit inside the 2 mm on both side faces (misses of 4 µm and 3 µm). Their own later lanes are not forced, by this gate, to rebuild the sides. This gate does not switch the stick to plain blocks.

The lines work does not start from this gate. The row of ten has not been measured.

Every rig map records a clasp gap of 0.03 m. That is the gap the clasp clip uses when the hooks swing out. At the end of the fold the hooks are not the side faces: the shell is, and nothing sticks out of ±0.10 m by more than 2 mm. This gate does not add nine gaps of 3 cm, and it does not report a 2.27 m row. Whether a real row shows a gap is gate 2, when the hook and the lift exist.

## Files

- `gate1-blind.json` — the metres to re-add, with no verdict.
- `gate1-faces.json` — the full measure, including the author's box, the eye split, and the rest pose.
- `measure.mjs` — the measure. `node engine-tests/gearlings/stick-row/measure.mjs` from the worktree root.
