"""dump_all.py RUN_DIR: run src_dump.py on every motion-capture clip the moves may start from (ActorCore with its
robot, MoCap Online with its MotusMan mesh), skipping ones already dumped. Writes RUN_DIR/src/npz/<name>.npz,
RUN_DIR/src/glb/<name>.glb and RUN_DIR/src/sources.json (name -> source file, robot, kind)."""
import os, sys, json, subprocess, re
RUN = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
BL = '/Users/tony.guillaro/Code/nerdy-games/.blender-studio/blender.sh'
AC = ['/Users/tony.guillaro/ai-runs/riverheart/motion/actorcore',
      '/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/anim/source/actorcore']
MO = '/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/anim/source/mocaponline'
jobs = []
for d in AC:
    for n in sorted(os.listdir(d)):
        mdir = os.path.join(d, n, 'Motion'); adir = os.path.join(d, n, 'Actor')
        if not os.path.isdir(mdir):
            continue
        fbx = [f for f in os.listdir(mdir) if f.lower().endswith('.fbx')][0]
        rob = sorted(os.listdir(adir))[0]
        jobs.append(dict(name='ac_' + n, src=os.path.join(mdir, fbx), robot=os.path.join(adir, rob, rob + '.fbx'), kind='actorcore'))
MOB = os.path.join(MO, 'mobility-pro/FBX_Mobility_27B_Pro/Animation/Root_Motion')
want_mob = ['Stand_Relaxed_Idle', 'Stand_Relaxed_To_Crouch', 'Crouch_To_Stand_Relaxed', 'Crouch_Idle', 'Walk_F_Loop',
            'Walk_B_Loop', 'Stand_Relaxed_To_Walk_F', 'Walk_F_To_Stand_Relaxed', 'Stand_Relaxed_To_Walk_B',
            'Walk_B_To_Stand_Relaxed', 'CrouchWalk_F_Loop', 'CrouchWalk_B_Loop']
for f in sorted(os.listdir(MOB)):
    base = re.sub(r'(_v\d+)?\.fbx$', '', f).replace('MOB1_', '')
    if base in want_mob:
        jobs.append(dict(name='mob_' + re.sub(r'\.fbx$', '', f).replace('MOB1_', ''), src=os.path.join(MOB, f), robot=None, kind='mocaponline'))
LDR = os.path.join(MO, 'ladder-pro/FBX_Ladder_Pro/Animation/Root_Motion')
want_ldr = ['Std_Rlx_To_Ascd_LU', 'Std_Rlx_To_Ascd_RU', 'Ascd_LU_Loop', 'Ascd_RU_Loop', 'Ascd_LU_Stop', 'Ascd_RU_Stop',
            'Ascd_LU_To_Std_Rlx', 'Ascd_RU_To_Std_Rlx', 'Ascd_LU_Idle']
for f in sorted(os.listdir(LDR)):
    m = re.match(r'LDR_(I230|I400|O12)_(.*)\.fbx$', f)
    if m and m.group(2) in want_ldr:
        jobs.append(dict(name='ldr_' + m.group(1) + '_' + m.group(2), src=os.path.join(LDR, f), robot=None, kind='mocaponline'))
os.makedirs(os.path.join(RUN, 'src', 'npz'), exist_ok=True); os.makedirs(os.path.join(RUN, 'src', 'glb'), exist_ok=True)
log = open(os.path.join(RUN, 'src', 'logs', 'dump_all.log'), 'a')
for j in jobs:
    out = os.path.join(RUN, 'src', 'npz', j['name'] + '.npz'); glb = os.path.join(RUN, 'src', 'glb', j['name'] + '.glb')
    if os.path.exists(out) and os.path.exists(glb):
        continue
    cmd = [BL, '-b', '--factory-startup', '--disable-autoexec', '--offline-mode', '--python', os.path.join(HERE, 'src_dump.py'),
           '--', j['src'], out, '--glb', glb] + (['--robot', j['robot']] if j['robot'] else [])
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    lines = [l for l in (r.stdout + r.stderr).splitlines() if l.startswith(('dumped', 'robot', 'Error', 'Traceback')) or 'Error' in l]
    log.write(j['name'] + ' rc=%d ' % r.returncode + ' | '.join(lines) + '\n'); log.flush()
json.dump(jobs, open(os.path.join(RUN, 'src', 'sources.json'), 'w'), indent=1)
log.write('ALL DONE\n')
