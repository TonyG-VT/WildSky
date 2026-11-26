# Cloth and skin stretch probe, in background Blender. Nothing is saved.
# Poses the rig (a clip frame and/or bone turns you give), skins the meshes the way Blender deforms them,
# and lists every mesh edge that has grown past --ratio times its bind length and by more than
# --grow (file units), with the bones that move its two ends. Torn or wrung cloth shows up here as a
# cluster of grown edges; the bones listed say whose weights to look at.
#
# Run (studio Blender, background, on a COPY):
#   ~/Code/nerdy-games/.blender-studio/blender.sh -b COPY.blend --python stretch_probe.py -- OUT.json \
#       [--rig NAME] [--meshes shirt,sweater] [--clip NAME --frame N] [--turn BONE:AXIS:DEG]... \
#       [--ratio 2] [--grow 0.006] [--top 10]
#   --turn  turns a pose bone about its own X, Y or Z axis by DEG degrees, after the clip frame (Y is the
#           bone's length: a roll). Repeat it for several bones; it composes with the bone's clip pose.
#   Prints one line per mesh: edges, how many grew too far, the most one grew, and the bones at their ends.
#   The edge lengths are in the mesh's own units; the median growth of all edges is taken as the scale,
#   so a mesh scaled as a whole doesn't count as stretched.
#   A mesh whose modifiers change its point count (subdivision, for example) is skipped.
#
# This is a Blender port of the in-game probe ~/ai-runs/riverheart/wed/body-work/scripts/stretch-probe.js
# (2026-11-26), which did the same from PlayCanvas's live bones on the CPU (same 2x and 0.006 bars).
# Written for the character-rigging skill, 2026-11-26.
import bpy, json, math, sys
from mathutils import Quaternion, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if not argv or argv[0].startswith('--'):
    raise SystemExit('give OUT.json after --')
out_path = argv[0]


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


RATIO, GROW, TOP = float(opt('--ratio', 2)), float(opt('--grow', 0.006)), int(opt('--top', 10))
rigs = [o for o in bpy.data.objects if o.type == 'ARMATURE']
arm = bpy.data.objects[opt('--rig')] if opt('--rig') else max(rigs, key=lambda o: len(o.data.bones))
if opt('--meshes'):
    meshes = [bpy.data.objects[n] for n in opt('--meshes').split(',')]
else:
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' and m.object == arm for m in o.modifiers)]
sc = bpy.context.scene
if arm.animation_data is None:
    arm.animation_data_create()
ad = arm.animation_data
for tr in ad.nla_tracks:
    tr.mute = True
ad.action = None
for pb in arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
if opt('--clip'):
    act = bpy.data.actions[opt('--clip')]
    ad.action = act
    try:
        ad.action_slot = act.slots[0]
    except Exception:
        pass
sc.frame_set(int(opt('--frame', 0)))
turns = [argv[i + 1] for i, a in enumerate(argv) if a == '--turn' and i + 1 < len(argv)]
if turns:
    # Bake the clip's pose into the bones, drop the action, then add the turns on top.
    held = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
    ad.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis = held[pb.name]
        pb.rotation_mode = 'QUATERNION'
    for t in turns:
        bone, axis, deg = t.split(':')
        ax = Vector({'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[axis.upper()])
        pb = arm.pose.bones[bone]
        pb.rotation_quaternion = pb.rotation_quaternion @ Quaternion(ax, math.radians(float(deg)))
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()

report = {'file': bpy.data.filepath, 'clip': opt('--clip'), 'frame': int(opt('--frame', 0)), 'turns': turns,
          'ratio': RATIO, 'grow': GROW, 'meshes': {}}
for ob in meshes:
    me = ob.data
    ev = ob.evaluated_get(dg)
    em = ev.to_mesh()
    if len(em.vertices) != len(me.vertices):
        print('skip', ob.name, '(its modifiers change its point count)')
        ev.to_mesh_clear()
        continue
    rest = [v.co.copy() for v in me.vertices]
    now = [v.co.copy() for v in em.vertices]
    ev.to_mesh_clear()
    names = [g.name for g in ob.vertex_groups]
    edges = []
    for e in me.edges:
        a, b = e.vertices
        r0 = (rest[a] - rest[b]).length
        if r0 < 1e-6:
            continue
        edges.append((a, b, r0, (now[a] - now[b]).length))
    ratios = sorted(n / r for _, _, r, n in edges)
    s = ratios[len(ratios) // 2] if ratios else 1.0
    grown = sorted(((n / s - r, n / s / r, a, b, r) for a, b, r, n in edges if n / s / r > RATIO and n / s - r > GROW), reverse=True)
    bones, ends = {}, set()
    for _, _, a, b, _ in grown:
        ends.update((a, b))
    for v in ends:
        for g in me.vertices[v].groups:
            if g.weight > 0.004:
                p = bones.setdefault(names[g.group], [0, 0.0])
                p[0] += 1
                p[1] += g.weight
    worst = [{'grew': round(g, 4), 'times': round(t, 2), 'bind': round(r, 4),
              'a': [round(x, 3) for x in rest[a]], 'b': [round(x, 3) for x in rest[b]]} for g, t, a, b, r in grown[:TOP]]
    top_bones = sorted(bones.items(), key=lambda kv: -kv[1][1])
    report['meshes'][ob.name] = {'edges': len(edges), 'scale': round(s, 4), 'grown': len(grown), 'ends': len(ends),
                                 'most_grown': round(grown[0][0], 4) if grown else 0.0,
                                 'bones': {k: [n, round(w, 2)] for k, (n, w) in top_bones}, 'worst': worst}
    print('%-10s %6d edges | %4d grown past %gx and %g | most %.4f | bones: %s' % (
        ob.name, len(edges), len(grown), RATIO, GROW, report['meshes'][ob.name]['most_grown'],
        ', '.join('%s %.1f' % (k, w) for k, (n, w) in top_bones[:4]) or '-'))
json.dump(report, open(out_path, 'w'), indent=1)
