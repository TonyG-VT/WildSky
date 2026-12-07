#!/bin/zsh
# The real Safari run, tried up to three times until a deadline: each try waits for a quiet screen (no keyboard or
# mouse input and no app switch for 15 minutes), then takes it over for about 42 minutes. A try that someone
# interrupts (the page hidden for more than 10 s) voids itself and the next one waits again.
#   zsh engine-tests/frametime/safari-attempts.sh DEADLINE_ISO
here=${0:A:h}
deadline=${1:-2026-12-07T09:15:00-05:00}
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"
for i in 1 2 3; do
  node $here/run-safari.mjs --soak 1800 --window 60 --windows 3 --quiet-minutes 15 --deadline $deadline --name safari-2-try$i
  code=$?
  echo "try $i ended with $code"
  if [ $code -eq 0 ] || [ $code -eq 3 ]; then break; fi
done
