#!/bin/zsh
# chain.sh RUN NAME SOLE: from her dressed file to her face steps: skin, clips, keys, face setup, landmarks, faces.
set -u
RUN=$1; N=$2; SO=$3
BL=$HOME/Code/nerdy-games/.blender-studio/blender.sh; PY=$HOME/.local/opt/coacd-1.0.14/bin/python
cd $RUN
$BL -b --factory-startup --python-exit-code 1 --python scripts/r50_skin.py -- $RUN $N > logs/r50_$N.log 2>&1 || { echo "FAILED r50 $N"; exit 1; }
$PY -I scripts/c10_clips.py $RUN $N > logs/c10_$N.log 2>&1 || { echo "FAILED c10 $N"; exit 1; }
$BL -b --factory-startup work/$N/${N}_rig.blend --python-exit-code 1 --python scripts/r32_keys.py -- $RUN/clips-$N $RUN/clips-$N/work/clips_all.npz $RUN/work/$N/${N}_keyed.blend > logs/r32_$N.log 2>&1 || { echo "FAILED r32 $N"; exit 1; }
python3 scripts/f00_setup.py $RUN $N > logs/f00_$N.log 2>&1 || { echo "FAILED f00 $N"; exit 1; }
$PY -I scripts/f02_params.py $RUN $N $SO > logs/f02_$N.log 2>&1 || { echo "FAILED f02 $N"; exit 1; }
zsh scripts/f01_build.sh $RUN $N || { echo "FAILED face $N"; exit 1; }
echo "chain done $N $(date +%H:%M:%S)"
