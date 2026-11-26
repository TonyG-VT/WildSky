# Share a limb bone's skin weights along its twist bones, cap each point at 4 bones, and (optionally)
# export the rig as a GLB with the settings that kept skins, shape keys and clips.
#
# Why: a rig can have twist bones that carry no skin (Tripo's biped rig had none on any of its twist
# bones on Riverheart's lead character, 2026-11-26). Then every point of a sleeve turns with the
# upper-arm bone, all of its roll lands in the short blend at the armpit, and past about 45 degrees
# the cloth wrings there. Here each point's weight is shared by how far down the bone it lies:
#   the first bone of a chain takes none of the roll (at the shoulder), the last takes all of it
#   (at the elbow), the ones between take their share (hat functions over 0..1).
# With three bones (twist02, twist01, upper) the shares are [max(0,1-2f), 1-|2f-1|, max(0,2f-1)],
# f = (t - FROM) / (TO - FROM) clamped to 0..1, t = 0 at the upper bone's head and 1 at the end bone's head.
# The engine must then turn each twist bone back each frame (for a Tripo chain, where Twist02 hangs from
# Twist01 which hangs from Upperarm: each twist bone turns back by -roll/2 about the arm's length).
# Left unturned, the twist bones follow the upper arm and the character moves exactly as before.
#
# Run (studio Blender, background, on a COPY of the .blend):
#   ~/Code/nerdy-games/.blender-studio/blender.sh -b COPY.blend --python twist_weights.py -- \
#       --out WORK [--rig NAME] [--limb CHAIN@END]... [--from 0.08] [--to 0.92] [--cap 4] \
#       [--meshes a,b] [--control] [--export FILE.glb] [--objects a,b,c]
#   --limb   bones from the one that takes none of the roll to the one that takes all, then @ and the
#            bone whose head ends the span. Default (Tripo biped names), both sides:
#            L_UpperarmTwist02,L_UpperarmTwist01,L_Upperarm@L_Forearm  and the same with R_.
#            The weight shared is the sum of the point's weights on the chain's bones. Run it once, on
#            the file before any twist weights: a second run moves points the cap cut (tested 2026-11-26).
#   --rig    armature object (default: the armature with the most bones)
#   --meshes meshes to change (default: every mesh with an Armature modifier on the rig)
#   --control  change no weight; save and export only. Compare its GLB with the file the game has:
#            byte-identical proves the export alone changes nothing.
#   --export write a GLB (pose reset to rest at frame 0, clips from NLA tracks, shape keys kept).
#   --objects objects to export (default: the rig, its parents, and the meshes it deforms or carries).
# Writes WORK/twist.blend (or control.blend; a copy, never the opened file) and WORK/twist-report.json.
#
# From: ~/Code/nerdy-games/.helpers/riverheart-body/tools/body/blender/twist_weights.py, lane/body
# commit 7967d17 (2026-11-26 12:36), made general for the character-rigging skill (2026-11-26).
import bpy, json, os, sys, time

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


def opts(name):
    return [argv[i + 1] for i, a in enumerate(argv) if a == name and i + 1 < len(argv)]


WORK = opt('--out')
if not WORK:
    raise SystemExit('give --out WORK_FOLDER after --')
WORK = os.path.abspath(WORK)
os.makedirs(WORK, exist_ok=True)
CONTROL = '--control' in argv
FROM, TO = float(opt('--from', 0.08)), float(opt('--to', 0.92))
CAP = int(opt('--cap', 4))
limbs = opts('--limb') or ['%s_UpperarmTwist02,%s_UpperarmTwist01,%s_Upperarm@%s_Forearm' % ((s,) * 4) for s in 'LR']

t0 = time.time()
sc = bpy.context.scene
rigs = [o for o in bpy.data.objects if o.type == 'ARMATURE']
if not rigs:
    raise SystemExit('no armature in this file')
arm = bpy.data.objects[opt('--rig')] if opt('--rig') else max(rigs, key=lambda o: len(o.data.bones))
if opt('--meshes'):
    meshes = [bpy.data.objects[n] for n in opt('--meshes').split(',')]
else:
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' and m.object == arm for m in o.modifiers)]
report = {'source_blend': bpy.data.filepath, 'rig': arm.name, 'control': CONTROL, 'from': FROM, 'to': TO, 'cap': CAP,
          'limbs': limbs, 'meshes': {}}

spec = []
for s in limbs:
    chain, end = s.split('@')
    chain = chain.split(',')
    missing = [b for b in chain + [end] if b not in arm.data.bones]
    if missing:
        print('skip limb', s, '(no bone', ', '.join(missing) + ')')
        continue
    spec.append((chain, end))


def share_out(ob):
    """One mesh's chain weights shared along each chain. Returns what it did, for the report."""
    did = {}
    mw = ob.matrix_world
    for chain, end in spec:
        full = chain[-1]
        if not any(n in ob.vertex_groups for n in chain):
            continue
        for name in chain:
            if name not in ob.vertex_groups:
                ob.vertex_groups.new(name=name)
        level_at = [ob.vertex_groups[n].index for n in chain]
        n_levels = len(level_at)
        head = arm.matrix_world @ arm.data.bones[full].head_local
        tip = arm.matrix_world @ arm.data.bones[end].head_local
        axis = tip - head
        length = axis.length
        axis.normalize()
        points = cut = 0
        most_cut = 0.0
        cut_bones = {}
        along = [1e9, -1e9]
        for v in ob.data.vertices:
            w = 0.0
            others = []
            for g in v.groups:
                if g.group in level_at:
                    w += g.weight
                elif g.weight > 1e-6:
                    others.append((g.group, g.weight))
            if w <= 1e-6:
                continue
            t = ((mw @ v.co) - head).dot(axis) / length
            along = [min(along[0], t), max(along[1], t)]
            f = min(1.0, max(0.0, (t - FROM) / (TO - FROM)))
            if n_levels == 1:
                share = [1.0]
            elif n_levels == 3:
                # the original's own expressions, so its output is reproduced bit for bit
                share = [max(0.0, 1 - 2 * f), 1 - abs(2 * f - 1), max(0.0, 2 * f - 1)]
            else:
                share = [max(0.0, 1 - abs(f * (n_levels - 1) - i)) for i in range(n_levels)]
            mine = [(i, w * s) for i, s in zip(level_at, share) if s > 1e-6]
            # No point is moved by more than CAP bones: the smallest weights go, the rest are scaled back to the old total.
            keep = sorted(mine + others, key=lambda p: -p[1])
            if len(keep) > CAP:
                total = sum(p[1] for p in keep)
                most_cut = max(most_cut, sum(p[1] for p in keep[CAP:]))
                for i, x in keep[CAP:]:
                    c = cut_bones.setdefault(ob.vertex_groups[i].name, [0, 0.0, 0.0])
                    c[0] += 1
                    c[1] += x
                    c[2] = max(c[2], x)
                keep = keep[:CAP]
                scale = total / sum(p[1] for p in keep)
                keep = [(i, x * scale) for i, x in keep]
                cut += 1
            kept = dict(keep)
            for i in level_at + [o[0] for o in others]:
                if i in kept:
                    ob.vertex_groups[i].add([v.index], kept[i], 'REPLACE')
                else:
                    ob.vertex_groups[i].remove([v.index])
            points += 1
        did[full] = {'points': points, 'cut_to_cap': cut, 'most_weight_cut': round(most_cut, 4),
                     'along_bone': [round(along[0], 3), round(along[1], 3)],
                     'cut_bones': {k: [c[0], round(c[1], 2), round(c[2], 3)] for k, c in sorted(cut_bones.items())}}
    return did


def weights_check(ob):
    """How many bones move a point at most, how far any point's weights are from 1, and the points on each chain bone."""
    most = 0
    off = 0.0
    on = {}
    chain_names = {n for chain, _ in spec for n in chain}
    for v in ob.data.vertices:
        gs = [(g.group, g.weight) for g in v.groups if g.weight > 1e-6]
        most = max(most, len(gs))
        if gs:
            off = max(off, abs(sum(w for _, w in gs) - 1))
        for i, w in gs:
            name = ob.vertex_groups[i].name
            if name in chain_names:
                p = on.setdefault(name, [0, 0.0])
                p[0] += 1
                p[1] += w
    return {'most_bones_on_a_point': most, 'furthest_from_1': round(off, 5),
            'chain_bones': {k: [n, round(w, 1)] for k, (n, w) in sorted(on.items())}}


for ob in meshes:
    before = weights_check(ob)
    did = {} if CONTROL else share_out(ob)
    report['meshes'][ob.name] = {'before': before, 'shared': did, 'after': weights_check(ob)}
    print('mesh', ob.name, json.dumps(report['meshes'][ob.name]))

blend = os.path.join(WORK, 'control.blend' if CONTROL else 'twist.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend, copy=True)
report['blend'] = blend

out = opt('--export')
if out:
    out = os.path.abspath(out)
    # Rest pose at frame 0, no active action: the clips go out from their NLA tracks.
    ad = arm.animation_data
    if ad:
        ad.action = None
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    sc.frame_set(0)
    bpy.context.view_layer.update()
    if opt('--objects'):
        objs = [bpy.data.objects[n] for n in opt('--objects').split(',')]
    else:
        objs, p = [arm], arm.parent
        while p:
            objs.append(p)
            p = p.parent
        for o in bpy.data.objects:
            q, carried = o.parent, False
            while q:
                carried = carried or q == arm
                q = q.parent
            if o in meshes or carried:
                objs.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=False, export_yup=True,
                              export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
                              export_image_format='AUTO', export_skins=True, export_def_bones=False,
                              export_rest_position_armature=True, export_all_influences=False, export_animations=True,
                              export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_range=False,
                              export_anim_slide_to_zero=True, export_optimize_animation_size=False,
                              export_bake_animation=False, export_morph=True, export_morph_animation=False,
                              export_extras=True, export_cameras=False, export_lights=False)
    report['export'] = [out, os.path.getsize(out), [o.name for o in objs]]
    print('WROTE', out, os.path.getsize(out))
rep = os.path.join(WORK, 'twist-report-control.json' if CONTROL else 'twist-report.json')
json.dump(report, open(rep, 'w'), indent=1)
print('REPORT', rep)
print('DONE %.1fs' % (time.time() - t0))
