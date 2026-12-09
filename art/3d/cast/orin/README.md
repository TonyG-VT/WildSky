# Orin (3D Cast Character)

- **File**: `orin.glb` (9.91 MB, 114,786 triangles)
- **Height**: 1.7000 m (origin on floor between feet, facing `+Z`, `+Y` up, `+X` left)
- **Skeleton**: 83 joints (`rig-map 1`, 15 finger bones/hand, `L_/R_PalmSocket` & `PinchSocket`, twist & elbow/knee share bones, `L_Eye`/`R_Eye`/`Jaw`)
- **Talking face**: real 3D multi-layered eyes (sclera, concave iris dish, pupil funnel, clear cornea), teeth/gums/tongue (`tongueUp`, `tongueOut`), and 34 Rafi-compatible morph targets (`faceSet.ts` contract) mirrored onto brows and facial hair
- **Moves (30 fps)**: `idle`, `talk`, `gesture`, `point`, `walk` (`travel_speed_mps = 0.7667`)
- **Build scripts**: `tools/art/cast-orin-plum/`
