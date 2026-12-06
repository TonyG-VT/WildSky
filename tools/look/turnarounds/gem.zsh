#!/bin/zsh
# Start one Gemini picture job detached, so several can run side by side.
#   gem.zsh JOB_DIR NAME BRIEF_FILE [REF_IMAGE ...]
# Runs tools/look/gem_image.py; its printed line goes to JOB_DIR/NAME.log and its process id to JOB_DIR/NAME.pid.
# GEM_ROLE and GEM_TRIES pass through (see gem_image.py). Wait for JOB_DIR/NAME.result.json.
set -u
HERE=${0:A:h}
JOB=$1; NAME=$2
mkdir -p $JOB
: ${GEM_ROLE:="character design sheet artist"}
export GEM_ROLE
nohup python3 $HERE/../gem_image.py "$@" > $JOB/$NAME.log 2>&1 &
echo $! > $JOB/$NAME.pid
echo "started $NAME pid $(cat $JOB/$NAME.pid)"
