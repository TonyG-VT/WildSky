"""The collision post (area.holds, a test fixture for the first-play check): a plain wooden post 0.3 m across
and 1.5 m high, with its collision shape. Round, radius 0.15 m, 64 sides (the flat of each side is 0.18 mm
inside the circle). Pivot: the middle of its foot (anchor.collision_post). Wood: the shared tex.wood, grain
running up the post.

Run: Blender -b --factory-startup --python tools/art/m1/props/collision_post.py
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propkit as K  # noqa: E402

R, H, SEGS = 0.15, 1.5, 64


def build():
    K.reset()
    wood = K.shared_mat("tex.wood", "wood")
    root = K.root("collision-post", extras={"radius_m": R, "height_m": H, "sides": SEGS,
                                            "pivot": "the middle of the post's foot (anchor.collision_post)"})
    post = K.cylinder("collision-post.wood", (0, 0, 0), (0, 0, H), R, segs=SEGS, mat=wood, tile=1.0)
    # turn the side UVs so the grain (along U in tex.wood) runs up the post
    me = post.data
    uvl = me.uv_layers.active.data
    for p in me.polygons:
        if len(p.vertices) == 4:
            for li in p.loop_indices:
                u, v = uvl[li].uv
                uvl[li].uv = (v, u)
    K.parent_keep(post, root)
    col = K.cylinder("collision-post.collision", (0, 0, 0), (0, 0, H), R, segs=SEGS, mat=None, smooth=False)
    K.collision(col, "collision-post.collision", root)
    out = os.path.join(K.OUT, "collision-post")
    K.export_glb(os.path.join(out, "collision-post.glb"), root)
    K.save_blend(os.path.join(out, "collision-post.blend"))
    print("POST_DONE", round(R * math.cos(math.pi / SEGS), 5), "m to each side's flat")


if __name__ == "__main__":
    build()
