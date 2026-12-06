#!/usr/bin/env python3
"""Writes tools/art/m1/export.yaml: the web export tool's config for the M1 kit's shared assets.

Ruling M12 (~/ai-runs/m1-min/rulings.md): the shared assets are exported from what exists, as it is, and their
known flaws are listed in the manifest's notes, not fixed. M13 drops the lines, tex.key-outline and
chime.tassel.offer. The kit's list is kit/m1-roost.yaml, assets.list.

Every model entry checks that the kit's marked nodes survive the export (expect_nodes, expect_markers): the names
come from the M1 manifests (art/3d/m1/characters/characters.json, props/props.json, world/world.json) and are
checked here against the source files first. Each entry's note is a list: what the asset is, then every known
flaw its report lists (characters.json, props.json, world.json and art/3d/m1/assembly.json), each as it is there.
The presets are the example config's (tools/art/export-example.yaml), copied as they are: their measurements
and reasons are there.

Run from aetherwild/:  /opt/homebrew/bin/python3 -I tools/art/m1/export_config.py
Then:  node tools/art/export_web.mjs tools/art/m1/export.yaml --cache ~/ai-runs/kit-assets/cache --browser-check
"""
import json
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(HERE, 'export.yaml')
M1 = os.path.join(REPO, 'art', '3d', 'm1')
REL = os.path.relpath(REPO, HERE)  # paths in the config are relative to it


def rel(*parts):
    return os.path.join(REL, *parts)


def load(*parts):
    with open(os.path.join(REPO, *parts)) as f:
        return json.load(f)


def glb_names(path):
    with open(path, 'rb') as f:
        b = f.read()
    n = struct.unpack_from('<I', b, 12)[0]
    d = json.loads(b[20:20 + n])
    names = [x.get('name', '') for x in d.get('nodes', [])]
    empties = {x.get('name', '') for x in d.get('nodes', []) if not any(k in x for k in ('mesh', 'camera', 'skin')) and not (x.get('extensions') or {}).get('KHR_lights_punctual')}
    return names, empties


def expand(name):
    """The tool's own expansion: "{01..10}" and "{a,b}"."""
    m = re.search(r'\{([^{}]+)\}', name)
    if not m:
        return [name]
    inner = m.group(1)
    if '..' in inner:
        a, b = inner.split('..')
        width = len(a) if a.startswith('0') else 0
        vals = [str(i).zfill(width) for i in range(int(a), int(b) + 1)]
    else:
        vals = inner.split(',')
    out = []
    for v in vals:
        out += expand(name[:m.start()] + v + name[m.end():])
    return out


def q(s):
    return json.dumps(s, ensure_ascii=False)


chars = {e['id']: e for e in load('art', '3d', 'm1', 'characters', 'characters.json')['files']}
props = {e['id']: e for e in load('art', '3d', 'm1', 'props', 'props.json')['props']}
world = load('art', '3d', 'm1', 'world', 'world.json')
assembly = load('art', '3d', 'm1', 'assembly.json')

M16_COLOR = "Note for every build (ruling M16): the ground's grass amounts live in COLOR_0's red channel, as the kit says (grass, kit/m1-roost.yaml); glTF also treats COLOR_0 as a colour, so every build turns vertex colours off on haven-ground.surface and islet.top, or the paths and bare ground draw dark."
M16_CHALK = "Note for every build (ruling M16): Rafi's file has no chalk mesh, so every build draws the same 1 by 6 cm stick on R_PinchSocket."
M16_TAIL = "Note for every build (ruling M16): Tassel's tail is 0.30 m, not the kit's 'about 0.5 m'."
M12 = 'Exported from what exists, as it is (ruling M12); the known flaws below are listed, not fixed: the test measures the engines, not the assets.'


def char_flaws(cid):
    out = []
    for f in chars[cid].get('known_flaws', []):
        sev = f.get('severity')
        src = ', '.join(x for x in (f.get('from'), f.get('id')) if x)
        out.append(f"Known flaw{' (' + sev + ')' if sev else ''}: {f['flaw']}" + (f' [{src}]' if src else ''))
    return out


def prop_flaws(pid):
    return [f'Known flaw: {f}' for f in props[pid].get('known_flaws', [])]


def world_flaws(keys):
    out = []
    for f in world.get('known_flaws', []):
        text = f if isinstance(f, str) else json.dumps(f)
        if any(k in text for k in keys):
            out.append(f'Known flaw: {text}')
    return out


def assembly_flaws(keys):
    return [f'Known flaw (the assembled piece, art/3d/m1/assembly.json): {f}' for f in assembly.get('known_flaws', []) if any(k in f for k in keys)]


# ---------------------------------------------------------------------------------------------------------------
# The models
# ---------------------------------------------------------------------------------------------------------------
FACES_X = ('He faces +X at rest, a quarter turn from the kit\'s +Z (in the kit\'s frame a facing of 90 degrees: a turn '
           'about +Y from +Z toward +X); his left is -Z and his right +Z; the origin is on the floor under him at rest.')
models = []
models.append(dict(
    id='skywright', source=rel('art', '3d', 'm1', 'characters', 'skywright.glb'), preset='character',
    expect_nodes=['L_Hand', 'R_Hand', 'L_Index1', 'R_Index1', 'L_Thumb1', 'R_Thumb1', '{L,R}_PalmSocket', '{L,R}_PinchSocket', 'Head'],
    expect_markers=['vis.{00..31}'],
    note=[M12,
          "The player's one look: hands fix 5's newest Skywright with the motion proof's six trellis climb clips (round 8b) and Tripo's ledge climb as the stand-in mantle (clip mantle). 1.25 m tall. " + FACES_X,
          f"The trellis climb clips match the trellis's rungs: rung spacing {chars['skywright']['climb']['trellis']['rung_spacing_m']} m, rungs {chars['skywright']['climb']['trellis']['rung_diameter_m']} m thick, {chars['skywright']['climb']['trellis']['trellis_rungs']} rungs; up: climb_on_bottom, climb_up (repeated), climb_off_top; down: climb_on_top, climb_down (repeated), climb_off_bottom. art/3d/m1/characters/characters.json gives every clip's contacts, offsets and loops.",
          'vis.00 to vis.31 are empty nodes over his body for the camera test, each a child of the bone it sits on.']
         + char_flaws('skywright')))
models.append(dict(
    id='tassel', source=rel('art', '3d', 'm1', 'characters', 'tassel.glb'), preset='character',
    seen_from_m=1.5, detail_views=['eye.L', 'body'],
    expect_nodes=['eye.{L,R}', 'eyelid.{L,R}', 'tail.root', 'tail.{01..20}', 'body', 'tassel', 'tail.rig'],
    textures={'normal': {'max_size': 2048}, 'baseColor': {'level': 3, 'rdo': False}},
    note=[M12,
          'As tools/art/tassel_kit.py builds it (art/3d/tassel/tassel.glb): rigid parts (the brass bead with its top cap, the knot of glowing thread, and eyes that turn and blink) and a tail of thread skinned to a chain of 21 joints (tail.root, tail.01 to tail.20), all moved by code. Its face looks along +Z and +X is its own left; the bead is about 0.1 m, its centre at the origin. Clips (reference): idle, point, look_left_right, happy_wiggle and blink; its swish is the tail\'s swish that happy_wiggle shows.',
          'Its glass lenses are the material tassel_glass, alpha BLEND.', M16_TAIL,
          'Export settings: its normal map keeps the source\'s 2048 px (the example config\'s Tassel entry says why); its base color is encoded at UASTC level 3 without RDO, because the preset\'s RDO lost too much of the alpha in its smallest mip levels; 1.5 m is the closest the export assumes the camera comes (BOC-20 has it fly 1 to 3 m from the child).']
         + char_flaws('tassel')))
models.append(dict(
    id='rafi', source=rel('art', '3d', 'm1', 'characters', 'rafi.glb'), preset='character',
    expect_nodes=['L_Hand', 'R_Hand', '{L,R}_PalmSocket', '{L,R}_PinchSocket', 'Head'],
    note=[M12,
          'Rafi, from hands fix 5\'s newest file, with finger bones and hand sockets; his chalk clips (chalk_mark, chalk_cross, chalk_write) and his cheer clip among his clips; 1.1 m tall. ' + FACES_X.replace('He faces', 'He faces'),
          'The file has no chalk mesh: his chalk is a stick 1 cm thick and 6 cm long that the build draws by code at R_PinchSocket (art/3d/m1/characters/README.md, the chalk; code-made shapes count as code, BOC-54). Each chalk clip\'s extras give chalk_touch_s and chalk_lift_s.', M16_CHALK]
         + char_flaws('rafi') + assembly_flaws(['Rafi (S1-2'])
         + ["Ruling M17 (the lead's, the same for every build): he chalks from anchor.rafi. As each Gearling lands he turns to face the board and plays chalk_mark (chalk_cross for each fifth mark) from a point that brings its chalk_touch_s within 1 second of the landing (from 0.5333 s, for example, 0.9 s after it); the mark and its number appear at chalk_touch_s, and a landing while a clip still plays starts it again from that point, blending over at most 0.2 s. From anchor.rafi his chalk stops short of the board in every build, so K10's chalking part is judged as his turning to the board and making his chalk stroke as each mark appears."]))
DESIGNS = ['cubby', 'yawn', 'champ', 'boing', 'dandy', 'nugget', 'zoom', 'wag', 'hike', 'tock']
PARTS = {  # what code moves, beyond body, key, key-collar, the eyes and eyelids (the example config's lists)
    'cubby': ['wheel.{L,R}'], 'yawn': ['cap-tip', 'handle', 'leg.{L,R}'], 'champ': ['head', 'tail'],
    'boing': ['spring', 'pad'], 'dandy': ['canopy', 'canopy.panel.{1..6}', 'foot.{L,R}'], 'nugget': [],
    'zoom': ['mast', 'mast-step', 'sail', 'smile', 'fork-mount', 'fork.front', 'wheel.front', 'axle.rear', 'wheel.rear.{L,R}'],
    'wag': ['head', 'ear.{L,R}', 'leg.{FL,FR,BL,BR}'], 'hike': ['leg.{FL,FR,B}', 'foot.{FL,FR,B}'],
    'tock': ['wheel', 'pendulum', 'pendulum-mount'],
}
for i, g in enumerate(DESIGNS, 1):
    gid = f'gearling.{i:02d}'
    models.append(dict(
        id=gid, source=rel('art', '3d', 'm1', 'characters', f'{g}.glb'), preset='gearling', manifest_extras='all',
        expect_markers=['carry-spot', 'chirp'],
        expect_nodes=[gid, 'body', 'key', 'key-collar', 'eye.{L,R}', 'eyelid.{L,R}'] + PARTS[g] + [f'{g}.collision'],
        note=[M12,
              f'{g.capitalize()}, built by tools/art/gearling_kit.py (its header gives the conventions): metres, +Y up, +Z its forward and +X its own left; the root node {gid} stands at the floor centre; every part code moves is its own node with its pivot at its joint and its axes in its extras; {g}.collision is its collision shape; carry-spot and chirp are empty nodes. Its extras (motion family, personality, chirp, perch pose, key, eyelids, sizes, reference clips) are repeated below under the node names, for engines whose importers drop glTF extras.']
             + char_flaws(gid)))
PROP_WHAT = {
    'roost-frame': "The roost's frame, without perches (roost.frame); perch-spot.01 to perch-spot.10 mark the perch spots (roost.perches), with each spot's row and fill order in its extras.",
    'chalk-board': "Rafi's chalk board, blank; tally-area and number-area mark where code draws the tally and the number (their extras give their sizes); spot.chalk_board is where it stands.",
    'bakery': "Plum's bakery, walkable (piece.walk_in): its yard, its low wall and gate gap, the roof's walkable part (roof.corner.1 to roof.corner.4 mark its corners), its door leaf as a node of its own (bakery.door, the kit's door: its pivot on the hinge line) and its collision shapes.",
    'trellis': "The brass-rung trellis on the bakery wall that faces the yard, to the motion proof's trellis spec (piece.walk_in); climb.trellis marks its climbable face.",
    'barrel': 'The barrel, open at the top, with room for one Gearling; spot.inside marks the middle of its floor inside.',
    'dock': 'The sky-dock with its crane and low rails along its sides; spot.barrel marks where the barrel stands.',
    'perch': "The one perch mesh, made by the lead's script, with the brass and wood textures (roost.perches.look); code places one at each perch spot.",
    'collision-post': 'The plain wooden post, 0.3 m across and 1.5 m high, with its collision shape (area.holds, a test fixture).',
}
# every slot without RDO, for the models whose close or near views lost too much detail to the presets' RDO
NO_RDO = {slot: {'rdo': False} for slot in ('baseColor', 'normal', 'metallicRoughness', 'occlusion', 'emissive')}
for pid in ['roost-frame', 'chalk-board', 'bakery', 'trellis', 'barrel', 'dock', 'perch', 'collision-post']:
    e = props[pid]
    markers = [m['name'] for m in e.get('markers') or []]
    cols = [c['name'] for c in (e.get('collision') or {}).get('nodes', [])]
    moves = [m['name'] for m in e.get('nodes_that_move') or []]
    extra, tex = [], None
    if pid == 'bakery':
        extra = assembly_flaws(['yard\'s low wall', 'door\'s arch', 'KHR_materials_emissive_strength'])
        extra.append('Its glass is the only alpha BLEND material among the props.')
        tex = {**NO_RDO, 'normal': {'rdo': False, 'mipmap_filter': 'lanczos3'}}
        extra.append("Export settings: every texture without RDO, and its normal maps' mip levels made with lanczos3: the hero-prop preset's RDO lost too much detail in the close and near views, and lanczos4's small normal levels strayed too far from an independent lanczos3 chain.")
    if pid == 'trellis':
        extra = assembly_flaws(['trellis wing'])
        tex = NO_RDO
        extra.append("Export settings: every texture without RDO: the hero-prop preset's RDO lost too much detail in the near view.")
    entry = dict(id=pid, source=rel('art', '3d', 'm1', 'props', pid, f'{pid}.glb'), preset='hero-prop',
                 expect_nodes=[e.get('root_node') or pid] + moves + cols,
                 note=[M12, PROP_WHAT[pid] + ' At real size, in metres, its pivot at its floor; every collision shape is a closed convex mesh in its own node whose name ends in .collision (hide them and make colliders from them).'] + prop_flaws(pid) + extra)
    if markers:
        entry['expect_markers'] = markers
    if tex:
        entry['textures'] = tex
    models.append(entry)
ground_names, ground_empties = glb_names(os.path.join(M1, 'world', 'haven-ground.glb'))
models.append(dict(
    id='haven-ground', source=rel('art', '3d', 'm1', 'world', 'haven-ground.glb'), preset='hero-prop',
    expect_nodes=['haven-ground', 'haven-ground.surface', 'haven-ground.deck', 'haven-ground.underside', 'haven-ground.collision', 'wall', 'wall.collision'],
    expect_markers=sorted(n for n in ground_names if n.startswith(('anchor.', 'place.'))),
    textures={**NO_RDO, 'baseColor': {'level': 3, 'rdo': False}, 'normal': {'level': 3, 'rdo': False}},
    note=[M12,
          "The area's ground: the bank, the paths, the roost's deck, the island's edge and rocky underside, and the stone wall (wall, with wall.collision apart from haven-ground.collision); grass amounts in COLOR_0 of haven-ground.surface; every anchor (anchor.*) and where each prop goes (place.*), as empty nodes; the edge points in the root's extras (m1_edge_points). art/3d/m1/world/world.json and README.md give the layout, the anchors and the grass rules.",
          M16_COLOR, 'Seen close everywhere at the roost, so it is judged as a hero prop (3 m).',
          "Export settings: every texture without RDO, its base color and normal maps at UASTC level 3: the hero-prop preset's RDO lost too much detail in the close and near views, and too much of the normal map's directions."]
         + world_flaws(['COLOR_0', 'Texture repetition', 'rock maps', 'strata', 'skirt', 'buttresses', 'wall.collision', 'Edge points', 'no grass is drawn', 'haven-ground about', "ground's own review renders"])
         + assembly_flaws(['Edge points', 'renders show no grass', 'props\' and the world\'s own known flaws'])))
models.append(dict(
    id='islet', source=rel('art', '3d', 'm1', 'world', 'islet.glb'), preset='far-scenery',
    seen_from_m=8.5, near_view=True,
    expect_nodes=['islet', 'islet.top', 'islet.underside'],
    textures={'normal': {'level': 3, 'rdo': False}},
    note=[M12,
          'The small grassy islet off the edge, with its own grass amounts in COLOR_0 of islet.top. It has no collision: it is out of reach by design.', M16_COLOR,
          "Export settings: the far-scenery preset's texture settings, except its normal map, which is haven-ground's image and is encoded as haven-ground's is (UASTC level 3 without RDO: the preset's RDO lost too much of its directions); judged from 8.5 m (the kit's layout puts its near side about 8.5 m from the edge) with a near view at half that."]
         + world_flaws(['COLOR_0', 'islet has no collision', 'islet.glb holds'])
         + assembly_flaws(['The islet is out of'])))
models.append(dict(
    id='far-islands', source=rel('art', '3d', 'm1', 'world', 'far-islands.glb'), preset='far-scenery',
    render_check='full',
    expect_nodes=['far-islands', 'far.{1..4}'],
    note=[M12,
          'Four far islands, far.1 to far.4, each placed where it stands in the ground\'s frame (at anchor.far.1 to anchor.far.4; from the ground\'s origin ' + ', '.join(f"{k} {round(v['distance_m'])} m" for k, v in sorted(world['far_islands'].items())) + '), lighter in detail. A far clip plane of 2.5 km shows them all from anywhere on the island; some engines\' defaults stop at 1 km.',
          'Export settings: render_check full judges the whole views from the four sides only, since a close view of a file whose islands stand hundreds of metres apart would mostly show empty sky; the kit puts them at least 400 m away.']
         + world_flaws(['Tripo islands decimated', 'far-islands 5.8'])))

# Check the names against the sources before writing anything.
problems = []
for m in models:
    names, empties = glb_names(os.path.join(HERE, m['source']))
    have = set(names)
    for n in [x for pat in m.get('expect_nodes', []) for x in expand(pat)]:
        if n not in have:
            problems.append(f"{m['id']}: no node {n}")
    for n in [x for pat in m.get('expect_markers', []) for x in expand(pat)]:
        if n not in empties:
            problems.append(f"{m['id']}: {n} is not an empty node" + ('' if n in have else ' (missing)'))
        elif names.count(n) != 1:
            problems.append(f"{m['id']}: {n} is used {names.count(n)} times")
if problems:
    sys.exit('export_config.py: ' + '; '.join(problems))

# ---------------------------------------------------------------------------------------------------------------
# Textures, sounds and data files
# ---------------------------------------------------------------------------------------------------------------
TEX = os.path.join('art', '3d', 'm1', 'props', 'textures')
textures = []
for base, what in [('tex.brass', 'brushed brass with sparse darker patina, a tiling 1024 px PBR set made by script from noise'),
                   ('tex.wood', "wood, a tiling 1024 px PBR set: Poly Haven's plywood (CC0) maps as they come")]:
    for suffix, file, cs, role in [('', 'basecolor', 'srgb', 'base color'), ('.normal', 'normal', 'linear', 'normal map (OpenGL, green up, as glTF wants)'),
                                   ('.metallic-roughness', 'metallic-roughness', 'linear', 'metallic-roughness map (G roughness, B metal' + (', R occlusion' if base == 'tex.wood' else '') + ')')]:
        textures.append(dict(id=base + suffix, source=rel(TEX, f'{base}_{file}.png'), preset='small-texture', color_space=cs,
                             note=[f"{base}'s {role}: {what}, for the perches (the perch model already carries them). The kit lists {base} as one texture; its three maps are {base} (base color), {base}.normal and {base}.metallic-roughness."]))
for tid, what in [('tex.chalk', 'one chalk stroke, white on transparent, drawn top to bottom, for the tally marks'),
                  ('tex.chalk-digits', 'the chalk digits 0 to 9 on transparent, for the number under the tally'),
                  ('tex.grass-blade', 'a grass blade on transparent, for any team that wants one')]:
    entry = dict(id=tid, source=rel(TEX, f'{tid}.png'), preset='small-texture', wrap='clamp',
                 note=[f'{what}; {tid}.json (the file {tid}.layout) says how it is laid out.'])
    if tid == 'tex.chalk':
        entry.update(level=3, rdo=False)
        entry['note'].append("Export settings: UASTC level 3 without RDO: the small-texture preset's RDO lost too much of the alpha in its small mip levels.")
    textures.append(entry)
sounds = []
for i in range(1, 11):
    sounds.append(dict(id=f'chime.count.{i:02d}', source=rel('audio', 'game', 'chimes', f'chime-{i:02d}.wav'), preset='chime',
                       note=['The counting chime for ' + str(i) + (', with the count bell' if i in (5, 10) else '') + '.']))
sounds.append(dict(id='bell.ten', source=rel('audio', 'game', 'chimes', 'bell-ten.wav'), preset='chime', note=['The low bell of ten.']))
for i, g in enumerate(DESIGNS, 1):
    sounds.append(dict(id=f'chirp.gearling.{i:02d}', source=rel('audio', 'game', 'gearlings', f'{g}-chirp.wav'), preset='chirp',
                       note=[f"{g.capitalize()}'s chirp (gearling.{i:02d})."]))
for bid, extra in [('meadow', {}), ('gusts', {'ogg_bitrate': 256000}), ('edge', {'ogg_bitrate': 416000})]:
    s = dict(id=f'amb.wind.{bid}', source=rel('audio', 'game', 'ambience', f'wind-{bid}.wav'), preset='wind',
             note=[f'The {bid} wind bed, a seamless stereo loop.'])
    s.update(extra)
    sounds.append(s)
files = [dict(id='wind', source=rel('art', '3d', 'm1', 'world', 'wind.json'), path='wind.json',
              note=["The wind's gust curve (sky.wind, BOC-46), made by tools/art/m1/world/wind.py: strength 0 to 1, ten samples a second, looping every 60 s, with its direction (anchor.wind's -Z)."])]
ENV_NOTE = ("The shared day-sky map every team lights the game with (the lead's ruling L3, the kit's environment_light), "
            "made by tools/art/make_sky.py (art/3d/m1/env/, byte for byte): its sun is 50 degrees up at azimuth -45, from the front left (ruling M15); "
            "env/README.md says how to orient it and pair it with the kit's sun, and that each team still draws its own visible sky.")
for fid, fname, what in [('env.day-sky', 'day-sky.hdr', 'the map, 4096 x 2048 equirectangular Radiance HDR, linear Rec.709'),
                         ('env.day-sky-256', 'day-sky-256.hdr', 'the same sky at 256 x 128 (its diffuse light within 1% of the big map)'),
                         ('env.orientation-check', 'orientation-check.hdr', 'a test map for checking the orientation (env/README.md, Check it)'),
                         ('env.day-sky.data', 'day-sky.json', "the map's numbers: orientation, the sun, the light each facing receives, 9 spherical-harmonic coefficients"),
                         ('env.readme', 'README.md', 'how to use the map')]:
    files.append(dict(id=fid, source=rel('art', '3d', 'm1', 'env', fname), path=f'env/{fname}', note=[f'{what}.', ENV_NOTE]))
for tid in ['tex.chalk', 'tex.chalk-digits', 'tex.grass-blade']:
    files.append(dict(id=f'{tid}.layout', source=rel(TEX, f'{tid}.json'), path=f'{tid}.json', note=[f'How {tid} is laid out.']))

# ---------------------------------------------------------------------------------------------------------------
# Write the YAML: the example's presets as they are, then the entries, every string JSON-quoted.
# ---------------------------------------------------------------------------------------------------------------
example = open(os.path.join(REPO, 'tools', 'art', 'export-example.yaml')).read()
start = example.index('\npresets:\n') + 1
end = example.index('\nmodels:\n', start) + 1
presets = example[start:end]


def emit_entry(e, keys_first=('id', 'source', 'preset', 'before_first_play')):
    lines = []
    e = dict(e)
    e.setdefault('before_first_play', True)
    order = [k for k in keys_first if k in e] + [k for k in e if k not in keys_first and k != 'note'] + (['note'] if 'note' in e else [])
    for j, k in enumerate(order):
        v = e[k]
        lead = '  - ' if j == 0 else '    '
        if k == 'note':
            lines.append(f'{lead}note:')
            lines += [f'      - {q(x)}' for x in v]
        elif isinstance(v, (list, dict)):
            lines.append(f'{lead}{k}: {json.dumps(v, ensure_ascii=False)}')
        elif isinstance(v, bool):
            lines.append(f'{lead}{k}: {"true" if v else "false"}')
        elif isinstance(v, (int, float)):
            lines.append(f'{lead}{k}: {v}')
        else:
            lines.append(f'{lead}{k}: {q(v)}')
    return lines


out = ['# The web export config for the M1 kit\'s shared assets (kit/m1-roost.yaml, assets), written by',
       '# tools/art/m1/export_config.py: edit that script, not this file, and run it again.',
       '#   node tools/art/export_web.mjs tools/art/m1/export.yaml --cache ~/ai-runs/kit-assets/cache --browser-check',
       '# (Node needs PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"; run from aetherwild/.)',
       '# The presets are tools/art/export-example.yaml\'s, copied as they are; its header explains every setting.',
       '',
       'schema: aetherwild-web-export/1',
       f'note: {q("M1 kit assets (kit/m1-roost.yaml, assets), exported from what exists as it is (ruling M12, with M13).")}',
       '',
       f'out_dir: {q(rel("kit", "assets"))}',
       'plain_dir: plain',
       'ktx2_float_dir: ktx2-float',
       'manifest: manifest.json',
       'evidence_dir: ~/ai-runs/kit-assets/evidence',
       '',
       'render: { capture_height_px: 1800, fov_deg: 45 }',
       '',
       'model_defaults:',
       '  geometry: { meshopt: true, position_bits: 14, position_grid: file, texcoord_bits: 16, color_bits: 12, weight_bits: 8 }',
       '',
       presets.rstrip('\n'),
       '',
       'models:']
for m in models:
    out += emit_entry(m)
out += ['', 'textures:']
for t in textures:
    out += emit_entry(t)
out += ['', 'sounds:']
for s in sounds:
    out += emit_entry(s)
out += ['', 'files:']
for f in files:
    out += emit_entry(f)
with open(OUT, 'w') as fh:
    fh.write('\n'.join(out) + '\n')
n_notes = sum(len(x.get('note', [])) for x in models + textures + sounds + files)
print(f'wrote {os.path.relpath(OUT, REPO)}: {len(models)} models, {len(textures)} textures, {len(sounds)} sounds, {len(files)} files, {n_notes} note lines')
