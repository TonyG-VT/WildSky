#!/opt/homebrew/bin/python3 -I
"""Keeps one M1 engine team working from its start to its deadline (kit/m1-scoring.yaml, timeline).

Usage: /opt/homebrew/bin/python3 -I tools/helpers/team-loop.py STATE_DIR [--check]
  Start it under nohup, one per team. --check prints the first command it would run, and runs nothing.

STATE_DIR (~/ai-runs/m1-teams/TEAM, closed to every team) holds config.json, written by the lead:
  team           the team's name, as in engine-tests/TEAM
  tool           claude, codex, kimi or devin ("fake" is test_team_loop.py's stand-in)
  account        the nerdy ai-accounts account; a Claude team needs a slot of its own (2 or more)
  clone          the team's clone, ~/Code/nerdy-games/.helpers/m1-TEAM (tools/helpers/clone.sh)
  brief          the brief: the first prompt, also copied to CLONE/local/m1-lead/brief.md
  start, deadline  ISO 8601 times with their offset
  ports          the team's port block, A-B
  rounds         (optional) the shared rounds file, default ~/ai-runs/m1-teams/rounds.json:
                 {"rounds": [{"name": ..., "start": ISO time, "ended": null or an ISO time}]}
  stall_minutes  (optional, default 45)
  Test knobs, optional: poll_seconds (30), quick_seconds (300), backoff_seconds ([300, 600, 1200, 1800]),
  stall_seconds (overrides stall_minutes), term_seconds (20), commit_min_seconds (120).
The driver writes there loop.log (one line per event), state.json (what it is doing), runs/ (each run's
prompt and output), tool-files-start.json, and at the end deadline.json or stopped.json (the clone's HEAD
then, always written), deadline.bundle or stopped.bundle (a git bundle of the clone) and tool-files.json.
The team can read none of it.

What it does:
- It waits for the start, copies the brief in, and starts the team's AI with it inside the team's working
  setup: tools/helpers/team-sandbox.sh for Claude and Devin (through team-tool.sh), Codex's own sandbox
  with team-sandbox.sh --codex-switches, tools/sandbox/run.sh for Kimi.
- When a run ends (the AI ended its turn, hit a usage limit, failed or stalled), it stops every program the
  team still has running, then starts the AI again on the same session with a short note: the time, the hours left, the next round, any new message from the
  lead in CLONE/local/m1-lead/, and what ended the last run. A run that ends within quick_seconds waits
  first (5 minutes, doubling to 30), so an AI at a usage limit isn't started again and again. A session
  that can't be resumed twice running (or that the tool says is gone) is replaced by a fresh one, told to
  read its brief and notes.
- A run is stalled after stall_minutes with no new output and under 2 s of processor time used by the
  team's programs. The driver stops the team's programs and starts the AI again.
- Rounds (the lead's Safari rounds): from a round's start until the lead fills in its "ended", the team's
  AI and every program the team started (servers, browsers, builds) are stopped. It starts again after.
- Commit requests: a team whose AI can't commit (Devin's check refuses git commit) writes
  CLONE/local/m1-commit/request.json {"message": "..."}; the driver commits all of the clone's changes
  inside the team's working setup and writes local/m1-commit/result.json. It refuses a request made under
  commit_min_seconds before the deadline, so no commit can end after it.
- Messages from the lead: each new file in CLONE/local/m1-lead (a new name for each message) is named in
  the next note.
- The lead's controls, empty files in STATE_DIR: "restart" ends the current run and starts the AI again
  with the note (after a new message, say); "pause" stops the team until the file is removed; "stop"
  stops the team for good (a no-go) and records its HEAD in stopped.json.
- At the deadline it stops everything and records the clone's HEAD: the last commit before the deadline
  is the team's build. Every sleep ends at the deadline.
- Tool files: before the first run it fingerprints the files outside the clone that the team's AI tool
  reads when it starts and that the team's working setup lets it change (a Claude slot's settings, hooks,
  plugins and what .claude.json grants; Devin's settings and plugins; Kimi's programs and settings). At the
  end it lists every change in tool-files.json: something planted there would run later, outside any
  sandbox, when that tool or account is used again. The lead checks it before using them.
- A driver started again stops whatever the team left running first; one started after the end does
  nothing.

The team's programs are found as: the AI's process tree and process group, every process seen in them
since the start (checked by its start time), and their descendants; then anything whose command line names
the clone, anything with a file or working folder in the clone or CLONE.tmp, and anything listening on the
team's ports, except the Claude app's processes and everything under them (the lead's own work, which may
look at the clone too).

Everything the driver reads or writes in the clone or CLONE.tmp goes through TeamDir, which opens each
step without following links, so nothing a team leaves there can point the driver at another file. Git
runs on the clone only inside the team's working setup, because the clone's own git settings are the
team's to change.
"""
import ctypes
import datetime as dt
import errno
import hashlib
import json
import os
import re
import signal
import stat
import subprocess
import sys
import threading
import time
import uuid

HOME = os.path.realpath(os.path.expanduser('~'))
NERDY = os.path.join(HOME, '.local/bin/nerdy')
HERE = os.path.dirname(os.path.realpath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
SANDBOX = os.path.join(HERE, 'team-sandbox.sh')
TOOL_WRAPPER = os.path.join(HERE, 'team-tool.sh')
CODEX_OFF = os.path.join(HERE, 'codex-off.py')
RUN_SH = os.path.join(REPO, 'tools/sandbox/run.sh')
CODEX = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'
KIMI = os.path.join(HOME, '.kimi-code/bin/kimi')
KIMI_STATE = os.path.join(HOME, '.kimi-code')
NODE_BIN = os.path.join(HOME, '.local/share/fnm/aliases/default/bin')
DEVIN_OPEN = [os.path.join(HOME, '.local/share/devin'), os.path.join(HOME, '.config/devin')]
ENV_KEEP = ('HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM', 'TMPDIR', 'COMMAND_MODE',
            '__CF_USER_TEXT_ENCODING')
TOOLS_PATH = ':'.join([NODE_BIN, '/opt/homebrew/bin', '/opt/homebrew/sbin', os.path.join(HOME, '.local/bin'),
                       '/usr/local/bin', '/System/Cryptexes/App/usr/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'])
CLAUDE_DISALLOWED = ('Artifact ArtifactComments ArtifactData PushNotification RemoteTrigger SendMessage '
                     'ListAgents CronCreate CronDelete CronList ScheduleWakeup DesignSync Workflow')
LIMIT = re.compile(r'hit your (usage )?limit|usage limit|rate.?limit|quota|limit reached|too many requests|'
                   r'\b429\b|overloaded|credit balance|out of credits|insufficient credits', re.I)
REFUSED = 'rejected a tool call that requires confirmation'   # Devin's smart mode (devin-loop.py)
NO_SESSION = re.compile(r'no conversation found|session not found|no session found|unknown session|'
                        r'could not find (the )?session|no such session|no rollout found|thread not found', re.I)
KEYLIKE = re.compile(r'sk-[A-Za-z0-9_-]{8,}|tsk[_][!-~]{8,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|'
                     r'AKIA[0-9A-Z]{16}|xox[abposr]-[A-Za-z0-9-]{10,}|[A-Za-z0-9_+/=-]{40,}')
COMMIT_MIN_S = 120   # a commit request this near the deadline isn't started: it might end after it
LEAD_APP = '/Applications/Claude.app/'   # the lead's own work all runs under the Claude app's processes
# git by its full path, root's own file: a team can put a program named git first in its own PATH (Kimi's
# state folder, which run.sh puts first, is the team's to change)
GIT = '/Library/Developer/CommandLineTools/usr/bin/git'
HASH_CAP = 1 << 30   # a tool file over this many bytes is recorded by its size and time, not hashed
# What a team's AI tool reads when it starts, outside the clone, that the team's working setup lets it change
CLAUDE_TOOL_FILES = ('settings.json', 'settings.local.json', 'CLAUDE.md', '.mcp.json', 'plugins', 'hooks',
                     'commands', 'agents', 'skills', 'output-styles')
CLAUDE_GRANTS = ('mcpServers', 'allowedTools', 'enabledMcpjsonServers', 'enableAllProjectMcpServers')
DEVIN_TOOL_FILES = (os.path.join(HOME, '.config/devin'), os.path.join(HOME, '.local/share/devin/cli/plugins'))
KIMI_CHURN = {'sessions', 'logs', 'locks', 'cache', 'oauth', 'credentials', 'file-history', 'session_index.jsonl',
              'workspaces.json', 'updates', 'device_id', 'region'}
SESSION_ID = re.compile(r'^[A-Za-z0-9_.:-]{1,128}$')
TOOLS = ('claude', 'codex', 'kimi', 'devin', 'fake')


_LIBC = ctypes.CDLL('/usr/lib/libSystem.B.dylib', use_errno=True)
_LIBC.sandbox_check.restype = ctypes.c_int
_LIBC.sandbox_check.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
_LIBC.proc_pidpath.restype = ctypes.c_int
_LIBC.proc_pidpath.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]


def real_path(pid):
    """The file a process runs, as the system knows it (proc_pidpath), not what its command line says: any
    process can give itself any command line. None if there is no such process."""
    buf = ctypes.create_string_buffer(4096)
    return buf.value.decode('utf-8', 'replace') if _LIBC.proc_pidpath(pid, buf, 4096) > 0 else None


def sandboxed(pid):
    """Whether a live process runs in a sandbox. sandbox_check with no operation says 1 for a sandboxed process
    and 0 for one in none; it says 1 for a process that doesn't exist too, so the process is looked up first."""
    return real_path(pid) is not None and _LIBC.sandbox_check(pid, None, 0) == 1


def now():
    return dt.datetime.now(dt.timezone.utc)


def parse_time(s):
    t = dt.datetime.fromisoformat(s)
    if t.tzinfo is None:
        raise ValueError(f'time without an offset: {s}')
    return t


def local(t):
    return t.astimezone().strftime('%a %b %-d, %H:%M %Z')


def read_own(path, default=''):
    """A file of the driver's own (STATE_DIR) or the lead's."""
    try:
        with open(path, encoding='utf-8', errors='replace') as f:
            return f.read()
    except OSError:
        return default


def write_own(path, text):
    tmp = f'{path}.{uuid.uuid4().hex}.part'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write(text)
    os.replace(tmp, path)


def cpu(s):
    """ps's cumulative processor time ([[D-]HH:]MM:SS.ss) in seconds."""
    days = 0
    if '-' in s:
        d, s = s.split('-', 1)
        days = int(d)
    secs = 0.0
    for x in s.split(':'):
        secs = secs * 60 + float(x)
    return days * 86400 + secs


def descendants(rows, roots):
    """The roots and every process under them, from ps rows."""
    kids = {}
    for pid, r in rows.items():
        kids.setdefault(r[0], []).append(pid)
    out, todo = set(roots), list(roots)
    while todo:
        for k in kids.get(todo.pop(), []):
            if k not in out:
                out.add(k)
                todo.append(k)
    return out


class TeamDir:
    """Reads and writes under a folder the team can change but not replace (its clone, or CLONE.tmp). Each
    step is opened relative to the one above it and never through a link, so a link, a pipe or a folder
    the team swaps in can't send the driver to a file anywhere else. The root itself isn't followed either,
    and given its identity at the start ([device, inode]) it must still be that folder."""
    FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW

    def __init__(self, root, ident=None):
        self.root = root
        self.ident = list(ident) if isinstance(ident, (list, tuple)) else None

    def _dir(self, rel, make=False):
        fd = os.open(self.root, self.FLAGS)
        try:
            if self.ident is not None:
                st = os.fstat(fd)
                if [st.st_dev, st.st_ino] != self.ident:
                    raise OSError(errno.ESTALE, f'{self.root} is not the folder it was at the start')
            for part in [p for p in rel.split('/') if p]:
                if part in ('.', '..'):
                    raise ValueError(f'bad path {rel}')
                try:
                    nfd = os.open(part, self.FLAGS, dir_fd=fd)
                except FileNotFoundError:
                    if not make:
                        raise
                    os.mkdir(part, 0o755, dir_fd=fd)
                    nfd = os.open(part, self.FLAGS, dir_fd=fd)
                os.close(fd)
                fd = nfd
            return fd
        except BaseException:
            os.close(fd)
            raise

    def read(self, rel, limit=1 << 20):
        """The bytes of a regular file of at most limit bytes, or None."""
        d, name = os.path.split(rel)
        try:
            dfd = self._dir(d)
        except (OSError, ValueError):
            return None
        try:
            fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=dfd)
        except OSError:
            return None
        finally:
            os.close(dfd)
        try:
            st = os.fstat(fd)
            if not stat.S_ISREG(st.st_mode) or st.st_size > limit:
                return None
            chunks, got = [], 0
            while got <= limit:
                b = os.read(fd, 65536)
                if not b:
                    break
                chunks.append(b)
                got += len(b)
            return b''.join(chunks) if got <= limit else None
        finally:
            os.close(fd)

    def write(self, rel, data):
        d, name = os.path.split(rel)
        dfd = self._dir(d, make=True)
        try:
            tmp = f'.{name}.{uuid.uuid4().hex}'
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644, dir_fd=dfd)
            with os.fdopen(fd, 'wb') as f:
                f.write(data if isinstance(data, bytes) else data.encode('utf-8'))
            os.rename(tmp, name, src_dir_fd=dfd, dst_dir_fd=dfd)
        finally:
            os.close(dfd)

    def exists(self, rel):
        """True if anything at all (a file, a folder, a link, a pipe) is at rel."""
        d, name = os.path.split(rel)
        try:
            dfd = self._dir(d)
        except (OSError, ValueError):
            return False
        try:
            os.stat(name, dir_fd=dfd, follow_symlinks=False)
            return True
        except OSError:
            return False
        finally:
            os.close(dfd)

    def remove(self, rel):
        d, name = os.path.split(rel)
        try:
            dfd = self._dir(d)
        except (OSError, ValueError):
            return
        try:
            os.unlink(name, dir_fd=dfd)
        except OSError:
            pass
        finally:
            os.close(dfd)

    def move_out(self, rel, dest):
        """Moves a regular file out to dest (a path of the driver's own). False, with nothing left at dest, if
        it isn't one or if it has a second name (a hard link) the team could change it through."""
        d, name = os.path.split(rel)
        try:
            dfd = self._dir(d)
        except (OSError, ValueError):
            return False
        try:
            st = os.stat(name, dir_fd=dfd, follow_symlinks=False)
            if not stat.S_ISREG(st.st_mode):
                return False
            os.rename(name, dest, src_dir_fd=dfd)
            st = os.lstat(dest)
            if stat.S_ISREG(st.st_mode) and st.st_nlink == 1:
                return True
            os.unlink(dest)
            return False
        except OSError:
            return False
        finally:
            os.close(dfd)

    def files(self, rel):
        """{name: mtime} of the regular files in a folder."""
        try:
            dfd = self._dir(rel)
        except (OSError, ValueError):
            return {}
        try:
            out = {}
            for n in os.listdir(dfd):
                try:
                    st = os.stat(n, dir_fd=dfd, follow_symlinks=False)
                except OSError:
                    continue
                if stat.S_ISREG(st.st_mode):
                    out[n] = st.st_mtime
            return out
        finally:
            os.close(dfd)


class Driver:
    def __init__(self, state_dir):
        self.dir = os.path.realpath(state_dir)
        cfg = json.loads(read_own(os.path.join(self.dir, 'config.json')) or 'null')
        if not isinstance(cfg, dict):
            sys.exit(f'team-loop: no config.json in {self.dir}')
        self.team = cfg['team']
        self.tool = cfg['tool']
        if self.tool not in TOOLS:
            sys.exit(f'team-loop: unknown tool {self.tool}')
        self.account = str(cfg.get('account', '1'))
        helpers = os.path.realpath(os.path.join(HOME, 'Code/nerdy-games/.helpers'))
        clone = os.path.abspath(os.path.expanduser(cfg['clone']))
        # the clone's own name is never followed: a team can put a link in its place
        if os.path.realpath(os.path.dirname(clone)) != helpers:
            sys.exit('team-loop: the clone must be a folder directly in ~/Code/nerdy-games/.helpers')
        self.clone = os.path.join(helpers, os.path.basename(clone))
        self.tmp = self.clone + '.tmp'
        self.brief = os.path.realpath(os.path.expanduser(cfg['brief']))
        self.start = parse_time(cfg['start'])
        self.deadline = parse_time(cfg['deadline'])
        self.ports = cfg['ports']
        self.port_lo, self.port_hi = (int(x) for x in self.ports.split('-'))
        self.rounds_file = os.path.expanduser(cfg.get('rounds', '~/ai-runs/m1-teams/rounds.json'))
        self.poll = float(cfg.get('poll_seconds', 30))
        self.quick = float(cfg.get('quick_seconds', 300))
        self.backoff = [float(x) for x in cfg.get('backoff_seconds', [300, 600, 1200, 1800])]
        self.stall = float(cfg.get('stall_seconds', 60 * float(cfg.get('stall_minutes', 45))))
        self.term = float(cfg.get('term_seconds', 20))
        self.commit_min = float(cfg.get('commit_min_seconds', COMMIT_MIN_S))
        if self.tool == 'claude':
            if self.account in ('', '1', 'main'):
                sys.exit('team-loop: a Claude team needs a slot of its own (account 2 or more)')
            self.slot = os.path.join(HOME, f'.claude-rg-{self.account}')
        if os.path.islink(self.clone) or not os.path.isdir(os.path.join(self.clone, '.git')) or \
                not os.path.isfile(self.brief):
            sys.exit('team-loop: the clone (a folder with its .git, not a link) or the brief is missing')
        if self.deadline <= self.start:
            sys.exit('team-loop: the deadline is before the start')
        os.makedirs(self.tmp, exist_ok=True)
        os.makedirs(os.path.join(self.dir, 'runs'), exist_ok=True)
        self.state = json.loads(read_own(os.path.join(self.dir, 'state.json')) or '{}')
        self.proc = None
        self.seen = {}      # pid -> start time, for every process seen in the team's tree
        self.groups = {}     # the process groups of this driver's runs -> their leader's start time (prune())
        self.warned = set()
        self.dry = False        # --check: nothing is written to the state
        self.replacing = False   # verify() found the clone replaced and is writing the records
        self.tools_seen = None   # the tool files as they were before the last run (tool_watch())
        self.named = re.compile(re.escape(self.clone) + r'(?![A-Za-z0-9_-])')
        if 'ident' not in self.state:
            self.save(ident=self.ident())
        ident = self.state['ident']
        if not all(isinstance(ident.get(k), list) for k in ('clone', 'tmp', 'git')):
            sys.exit(f'team-loop: the clone, its .git or CLONE.tmp wasn\'t a folder at the start: {ident}')
        self.c = TeamDir(self.clone, ident['clone'])
        self.t = TeamDir(self.tmp, ident['tmp'])

    def ident(self):
        """The clone's, its .git's and CLONE.tmp's identity as folders. A team can delete its own clone and
        put a link in its place (to a closed folder, or another team's clone); run.sh and Codex's -C would
        follow it."""
        out = {}
        for k, p in (('clone', self.clone), ('tmp', self.tmp), ('git', os.path.join(self.clone, '.git'))):
            try:
                st = os.lstat(p)
                out[k] = [st.st_dev, st.st_ino] if stat.S_ISDIR(st.st_mode) else 'not a folder'
            except OSError:
                out[k] = 'missing'
        return out

    def verify(self):
        """Stops the team for good if its clone, its .git or CLONE.tmp isn't the folder it was at the start,
        and writes the records first: stopped.json (with what the clone's files say; git doesn't run on a
        replaced clone) and tool-files.json, so a restarted driver, which does nothing once a build has
        ended, leaves nothing unrecorded."""
        if self.replacing:
            raise SystemExit(3)
        if self.ident() == self.state.get('ident'):
            return
        self.replacing = True
        self.log(f'the clone or CLONE.tmp was replaced: {self.ident()} (was {self.state.get("ident")})')
        try:
            self.stop_team('clone replaced')
        except Exception as e:   # noqa: BLE001 - the records come whatever happened
            self.log(f'stopping the team failed: {e}')
        write_own(os.path.join(self.dir, 'replaced.json'),
                  json.dumps({'at': now().isoformat(timespec='seconds'), 'now': self.ident(),
                              'was': self.state.get('ident')}, indent=2) + '\n')
        try:
            self.record('stopped')
        except BaseException as e:   # noqa: BLE001 - record() raises the replacement again once it has written
            if not isinstance(e, SystemExit):
                self.log(f'recording failed: {e}')
        try:
            self.tool_check()
        except Exception as e:   # noqa: BLE001
            self.log(f'the tool files check failed: {e}')
        self.save(status='stopped: the clone or CLONE.tmp was replaced; the lead must look')
        raise SystemExit(3)

    # ---- records ----
    def log(self, msg):
        line = f'{now().astimezone().isoformat(timespec="seconds")} {msg}\n'
        with open(os.path.join(self.dir, 'loop.log'), 'a', encoding='utf-8') as f:
            f.write(line)

    def save(self, **kw):
        self.state.update(kw, updated=now().isoformat(timespec='seconds'))
        if not self.dry:
            write_own(os.path.join(self.dir, 'state.json'), json.dumps(self.state, indent=2) + '\n')

    def warn_once(self, key, msg):
        if key not in self.warned:
            self.warned.add(key)
            self.log(msg)

    def control(self, name):
        return os.path.exists(os.path.join(self.dir, name))

    def left(self):
        """Seconds to the deadline."""
        return (self.deadline - now()).total_seconds()

    def nap(self, s):
        """Sleeps s seconds, but never past the deadline."""
        time.sleep(max(0.05, min(s, self.left())))

    # ---- rounds ----
    def rounds(self):
        """[(start, round)] for the rounds whose start reads as a time; anything else is logged once and
        skipped."""
        try:
            d = json.loads(read_own(self.rounds_file) or '{}')
        except ValueError:
            d = None
        items = d.get('rounds', []) if isinstance(d, dict) else None
        if not isinstance(items, list):
            self.warn_once('rounds', f'rounds file {self.rounds_file} is not valid; treating it as no rounds')
            return []
        out = []
        for r in items:
            if isinstance(r, dict) and r.get('start'):
                try:
                    out.append((parse_time(str(r['start'])), r))
                except ValueError:
                    self.warn_once(f'round {r["start"]!r}', f'a round whose start isn\'t a time is skipped: {r["start"]!r}')
        return out

    def round_now(self):
        t = now()
        for t0, r in self.rounds():
            if t0 <= t and not r.get('ended'):
                return r
        return None

    def next_round(self):
        """(start, round) for the next round to start, or None."""
        t = now()
        later = [x for x in self.rounds() if x[0] > t]
        return min(later, key=lambda x: x[0]) if later else None

    # ---- the team's working setup ----
    def lines(self, cmd):
        r = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=300)
        if r.returncode != 0:
            raise RuntimeError(f'{os.path.basename(cmd[0])} failed: {r.stderr.strip()[-300:]}')
        return [x for x in r.stdout.splitlines() if x]

    def switches(self):
        return self.lines([SANDBOX, '--codex-switches', self.clone])

    def inside(self):
        """The command prefix that runs a command inside the team's working setup, in its clone."""
        if self.tool == 'claude':
            return [SANDBOX, '--config-dir', self.slot, self.clone, '--']
        if self.tool == 'devin':
            return [SANDBOX] + [a for p in DEVIN_OPEN for a in ('--open', p)] + [self.clone, '--']
        if self.tool == 'codex':
            return [CODEX, 'sandbox', '-P', 'm1team', '-C', self.clone] + self.switches() + ['--']
        if self.tool == 'kimi':
            return [RUN_SH, '--ports', self.ports, self.clone, KIMI_STATE, '--']
        return [SANDBOX, self.clone, '--']

    def env(self):
        # A short list from the driver's own environment and nothing more: the rest of the lead's holds the
        # Claude app's own session, message and browser channels, a GitHub token and the SSH agent.
        env = {k: os.environ[k] for k in ENV_KEEP if k in os.environ}
        env['PATH'] = TOOLS_PATH
        if self.tool in ('claude', 'devin'):
            env.update(TEAM_TOOL=self.tool, TEAM_CLONE=self.clone)
            env['CLAUDE_BIN' if self.tool == 'claude' else 'DEVIN_BIN'] = TOOL_WRAPPER
            env['ENABLE_CLAUDEAI_MCP_SERVERS'] = 'false'
        return env

    def command(self, n, prompt, resume):
        """The command and the text for its stdin (None for no stdin) for run n."""
        session = self.state.get('session')
        out = os.path.join(self.dir, 'runs', f'out-{n}')
        if self.tool == 'claude':
            if not session:
                session = str(uuid.uuid4())
                self.save(session=session)
                resume = False
            args = [NERDY, 'ai-accounts', 'claude', self.account, '-p', '--model', 'claude-opus-5-5',
                    '--effort', 'max', '--permission-mode', 'auto', '--strict-mcp-config',
                    '--disable-slash-commands', '--disallowedTools', CLAUDE_DISALLOWED,
                    '--output-format', 'stream-json', '--verbose']
            return args + (['--resume', session] if resume else ['--session-id', session]), prompt
        if self.tool == 'codex':
            common = (['-m', 'gpt-6-astra', '-c', 'model_reasoning_effort=ultra']
                      + self.lines([CODEX_OFF, self.account]) + self.switches()
                      + ['--disable', 'memories', '--skip-git-repo-check', '-o', out + '.md', '--json'])
            base = [NERDY, 'ai-accounts', 'codex', self.account, 'exec']
            if resume and session:
                return base + ['resume'] + common + [session, '-'], prompt
            return base + common + ['-C', self.clone, '-'], prompt
        if self.tool == 'kimi':
            return [RUN_SH, '--ports', self.ports, self.clone, KIMI_STATE, '--', KIMI, '-p', prompt,
                    '-m', 'kimi-code/k3.1-pro', '--output-format', 'stream-json'] + (['-c'] if resume else []), None
        if self.tool == 'devin':
            key = uuid.uuid4().hex
            self.t.write(f'job/{key}.md', prompt)
            self.save(devin_export=f'job/{key}.json')
            args = [NERDY, 'ai-accounts', 'devin', self.account] + (['-r', session] if resume and session else [])
            return args + ['--prompt-file', os.path.join(self.tmp, 'job', f'{key}.md'), '--model',
                           'claude-opus-5-5-max', '--permission-mode', 'smart', '--respect-workspace-trust',
                           'false', '--export', os.path.join(self.tmp, 'job', f'{key}.json')], None
        # fake: test_team_loop.py's stand-in, run inside the team sandbox like a real team, with sessions
        # handled as Claude's are
        if not session:
            session = str(uuid.uuid4())
            self.save(session=session)
            resume = False
        return self.inside() + [sys.executable, '-I', os.path.join(self.tmp, 'fake-ai.py')] + \
            (['--resume', session] if resume else ['--session-id', session]), prompt

    # ---- the team's programs ----
    def ps(self):
        """{pid: (ppid, pgid, processor seconds, start time, command)} of every live process (no zombies). ps
        writes a newline in a command line as \\012, so only a real newline ends a row (str.splitlines would also
        end one at a Unicode line separator, which a command line can hold); no byte can make it fail."""
        try:
            r = subprocess.run(['/bin/ps', '-A', '-ww', '-o', 'pid=,ppid=,pgid=,stat=,time=,lstart=,command='],
                               stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
        except (OSError, subprocess.TimeoutExpired) as e:
            self.log(f'ps failed: {e}')
            return {}
        rows = {}
        for line in r.stdout.decode('utf-8', 'replace').split('\n'):
            p = line.split(None, 10)
            if len(p) == 11 and 'Z' not in p[3] and p[0].isdigit() and p[1].isdigit() and p[2].isdigit():
                try:
                    rows[int(p[0])] = (int(p[1]), int(p[2]), cpu(p[4]), ' '.join(p[5:10]), p[10])
                except ValueError:
                    continue
        return rows

    def alive(self, rows):
        """The processes seen in the team's tree that are still the same processes (same start time)."""
        return {p for p, st in self.seen.items() if p in rows and rows[p][3] == st}

    def prune(self, rows):
        """Keeps a process group only while its leader (with the start time it had) or a process seen in the
        team's tree is still in it, so a number the system hands out again later can't name someone else's."""
        live = self.alive(rows)
        self.groups = {g: st for g, st in self.groups.items()
                       if (st is not None and g in rows and rows[g][3] == st)
                       or any(rows[p][1] == g for p in live)}

    def tree(self, rows, root):
        """The root, the processes seen in the team's tree, every process in the team's process groups, and
        all their descendants."""
        self.prune(rows)
        start = ({root} if root else set()) | self.alive(rows) | {p for p, r in rows.items() if r[1] in self.groups}
        return {p for p in descendants(rows, start) if p in rows}

    def lead_roots(self, rows):
        """The Claude app's own processes, known by the file each one runs (not its command line, which any
        process can set to anything) and by running in no sandbox, which no team's process can do."""
        return {p for p, r in rows.items() if r[4].startswith(LEAD_APP)
                and (real_path(p) or '').startswith(LEAD_APP) and not sandboxed(p)}

    def lead_side(self, rows):
        """The Claude app's processes and everything under them: the lead's own work (its shells and tools,
        the app's file watchers), which may look at the clone too."""
        return descendants(rows, self.lead_roots(rows))

    def keep(self, rows):
        keep = {0, 1, os.getpid()}
        p = os.getppid()
        while p > 1 and p not in keep:
            keep.add(p)
            p = rows.get(p, (1,))[0]
        return keep

    def track(self, root):
        rows = self.ps()
        if root in self.groups and self.groups[root] is None and root in rows and rows[root][1] == root:
            self.groups[root] = rows[root][3]     # the run's own group: its leader's start time, once seen
        for p in self.tree(rows, root):
            self.seen[p] = rows[p][3]
        return rows

    def cpu_of(self, root):
        rows = self.track(root)
        return sum(rows[p][2] for p in self.tree(rows, root) - self.keep(rows))

    def lsof(self, args):
        """lsof's output (it writes a newline in a file's name as \\n), or '' if it fails or takes over a minute."""
        try:
            r = subprocess.run(['/usr/sbin/lsof', '-nP', '-w'] + args, stdin=subprocess.DEVNULL,
                               capture_output=True, timeout=60)
            return r.stdout.decode('utf-8', 'replace')
        except (OSError, subprocess.TimeoutExpired) as e:
            self.log(f'lsof failed: {e}')
            return ''

    def team_pids(self, root=None):
        rows = self.ps()
        mine = self.tree(rows, root)
        # found by what they name, have open or listen on: never the lead's own
        other = {p for p, r in rows.items() if self.named.search(r[4])}
        pid = None
        for line in self.lsof(['-u', str(os.getuid()), '-Fpn']).split('\n'):
            if line.startswith('p'):
                pid = int(line[1:]) if line[1:].isdigit() else None
            elif line.startswith('n') and pid and pid not in other:
                f = line[1:]
                if f in (self.clone, self.tmp) or f.startswith(self.clone + '/') or f.startswith(self.tmp + '/'):
                    other.add(pid)
        other |= {int(x) for x in self.lsof([f'-iTCP:{self.port_lo}-{self.port_hi}', '-sTCP:LISTEN', '-t']).split()
                  if x.isdigit()}
        # Every program a team starts runs in a sandbox (team-sandbox.sh, run.sh or Codex's own), and nothing
        # in one can leave it. So one found only by what it names, has open or listens on, and that runs in
        # none, is the lead's (its builder-check watchers and harness runs, started apart from the Claude app)
        # or the owner's (an editor, Finder), never the team's.
        other = {p for p in other if p in rows and sandboxed(p)}
        found = mine | (other - self.lead_side(rows))
        return sorted((found & set(rows)) - self.keep(rows))

    def stop_team(self, why):
        root = self.proc.pid if self.proc and self.proc.poll() is None else None
        if root:
            self.track(root)
        for sig, wait in ((signal.SIGTERM, self.term), (signal.SIGKILL, 10)):
            pids = self.team_pids(root)
            if root and self.proc.poll() is None:
                # the AI's own process and its group, whatever ps and lsof found (they can fail)
                pids = sorted(set(pids) | {root})
                try:
                    os.killpg(root, sig)
                except (ProcessLookupError, PermissionError):
                    pass
            if not pids:
                break
            for p in pids:
                try:
                    os.kill(p, sig)
                except (ProcessLookupError, PermissionError):
                    pass
            end = time.time() + wait
            while time.time() < end:
                if self.proc:
                    self.proc.poll()   # collects the AI's own process once it has ended
                if not self.team_pids(None) and not (self.proc and self.proc.poll() is None):
                    break
                time.sleep(0.5)
        if self.proc:
            try:
                self.proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.log(f'the AI\'s own process {self.proc.pid} is still there after SIGKILL')
        left = self.team_pids(None)
        rows = self.ps()
        # what is still running stays known, so the next stop tries it again
        self.seen = {p: st for p, st in self.seen.items() if p in rows and rows[p][3] == st}
        self.log(f'stopped the team ({why})' + (f'; still running: {left}' if left else ''))

    # ---- git, only inside the team's working setup ----
    def head_direct(self):
        """HEAD's commit read from the clone's files, without git."""
        head = (self.c.read('.git/HEAD', 4096) or b'').decode('utf-8', 'replace').strip()
        if re.fullmatch(r'[0-9a-f]{40}', head):
            return head
        m = re.fullmatch(r'ref: (refs/heads/[A-Za-z0-9._/-]+)', head)
        if not m or '..' in m.group(1):
            return None
        loose = (self.c.read('.git/' + m.group(1), 4096) or b'').decode('utf-8', 'replace').strip()
        if re.fullmatch(r'[0-9a-f]{40}', loose):
            return loose
        for line in (self.c.read('.git/packed-refs', 64 << 20) or b'').decode('utf-8', 'replace').splitlines():
            p = line.split(' ', 1)
            if len(p) == 2 and p[1] == m.group(1) and re.fullmatch(r'[0-9a-f]{40}', p[0]):
                return p[0]
        return None

    def git_inside(self, script, *args, timeout=900, before_deadline=False):
        """Runs a git script in the clone inside the team's working setup ("$G" in it is git, by its full
        path). On a time-out it stops all of it (git, and anything a git hook of the team's started in its
        group), not just the wrapper. With before_deadline, it runs only if it can end commit_min seconds
        before the deadline, counted after the setup (Codex's switches take time to make)."""
        self.verify()
        cmd = self.inside() + ['/bin/sh', '-c', script, 'sh', GIT, *args]
        if before_deadline:
            if self.left() < self.commit_min:
                return subprocess.CompletedProcess(cmd, 1, '', f'not run: under {self.commit_min:.0f} s to the deadline')
            timeout = max(1.0, min(timeout, self.left() - self.commit_min / 4))
        p = subprocess.Popen(cmd, cwd=self.clone, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, encoding='utf-8', errors='replace', env=self.env(),
                             start_new_session=True)
        try:
            out, err = p.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except OSError:
                pass
            try:
                out, err = p.communicate(timeout=10)
            except subprocess.TimeoutExpired:   # something it started still holds its output open
                out, err = '', ''
                p.stdout.close()
                p.stderr.close()
                p.wait(timeout=10)
            err += f'\n(stopped after {timeout:.0f} s)'
        return subprocess.CompletedProcess(cmd, p.returncode, out, err)

    def record(self, name):
        """Writes STATE_DIR/NAME.json, always: the clone's HEAD read from its files (first, before any git
        runs) and from git, and NAME.bundle, a git bundle of the clone, checked outside the team's setup."""
        try:
            direct = self.head_direct()
        except Exception as e:   # noqa: BLE001 - a replaced clone: the record still comes
            direct, why = None, str(e)
        else:
            why = ''
        key = uuid.uuid4().hex
        bundle = os.path.join(self.dir, f'{name}.bundle')
        line, out, moved, replaced = '', '', False, None
        try:
            r = self.git_inside('G="$1"; shift; "$G" -c core.fsmonitor=false -c log.showSignature=false log -1 '
                                '--no-show-signature --format="%H %cI %s" && '
                                '"$G" -c core.fsmonitor=false bundle create "$1" --all', f'.git/m1-{key}.bundle')
            out = r.stdout + r.stderr
            line = r.stdout.strip().split('\n')[0] if r.returncode == 0 and r.stdout.strip() else ''
            moved = self.c.move_out(f'.git/m1-{key}.bundle', bundle)
        except SystemExit as e:   # the clone was replaced: what its files said is still recorded
            replaced, out = e, 'git didn\'t run: the clone, its .git or CLONE.tmp was replaced'
        except Exception as e:   # noqa: BLE001 - the record is written whatever git did
            out = f'git failed: {e}'
        rec = {'at': now().isoformat(timespec='seconds'), 'head': line, 'head_from_files': direct,
               'bundle': bundle if moved else None, 'git_output': out[-2000:]}
        if moved:
            rec['bundle_check'] = self.check_bundle(bundle, direct)
        if not direct:
            rec['warning'] = 'no commit could be read from the clone\'s files' + (f' ({why})' if why else '')
        elif not line.startswith(direct):
            rec['warning'] = 'git and the clone\'s files name different commits' if line else 'git named no commit'
        elif moved and not rec['bundle_check'].get('ok'):
            rec['warning'] = 'the bundle doesn\'t hold the commit the clone\'s files name'
        write_own(os.path.join(self.dir, f'{name}.json'), json.dumps(rec, indent=2) + '\n')
        self.log(f'recorded {name}: {line or direct or "no commit"}' + (' (bundle saved' + (
            ', checked)' if rec.get('bundle_check', {}).get('ok') else ', NOT good)') if moved else ' (no bundle)'))
        if replaced:
            raise replaced

    def check_bundle(self, bundle, head):
        """Takes the bundle into a new, empty repository outside the team's setup (git checks every object
        as it does) and checks that HEAD's commit and everything it reaches are in it. The bundle is only
        data here: nothing of the team's (its git settings, hooks) is read."""
        if not head:
            return {'ok': False, 'why': 'no commit to look for'}
        tmp = os.path.join(self.dir, f'bundle-check-{uuid.uuid4().hex}')
        env = {'PATH': '/usr/bin:/bin', 'HOME': tmp, 'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': '/dev/null',
               'LANG': 'C'}
        steps = [[GIT, 'init', '-q', '--bare', tmp], [GIT, '-C', tmp, 'bundle', 'unbundle', bundle],
                 [GIT, '-C', tmp, 'cat-file', '-e', f'{head}^{{commit}}'],
                 [GIT, '-C', tmp, 'rev-list', '--objects', '--quiet', head]]
        try:
            for cmd in steps:
                r = subprocess.run(cmd, env=env, cwd=self.dir, stdin=subprocess.DEVNULL, capture_output=True,
                                   text=True, errors='replace', timeout=900)
                if r.returncode != 0:
                    return {'ok': False, 'step': cmd[3] if cmd[1] == '-C' else cmd[1],
                            'why': (r.stderr or r.stdout).strip()[-500:]}
            return {'ok': True, 'commit': head}
        except (OSError, subprocess.TimeoutExpired) as e:
            return {'ok': False, 'why': str(e)}
        finally:
            subprocess.run(['/bin/rm', '-rf', tmp], stdin=subprocess.DEVNULL, capture_output=True)

    def commit_request(self):
        """Commits the clone's changes for a team whose AI can't, from local/m1-commit/request.json: Devin's
        (its check refuses git commit; the others commit themselves, so no git of the driver's runs in their
        setup while their AI does)."""
        if self.tool not in ('devin', 'fake'):
            return
        rel = 'local/m1-commit/request.json'
        self.verify()
        if not self.c.exists(rel):
            return
        raw = self.c.read(rel, 65536)
        self.c.remove(rel)   # whatever it is, so it can't block the next one
        msg = ''
        if raw is not None:
            try:
                d = json.loads(raw.decode('utf-8'))
                msg = str(d.get('message') or '').strip() if isinstance(d, dict) else ''
            except (ValueError, UnicodeDecodeError):
                msg = ''
        left = self.left()
        if raw is None:
            res = {'ok': False, 'output': 'request.json must be a plain file of at most 64 KB'}
        elif not msg:
            res = {'ok': False, 'output': 'request.json needs {"message": "..."}'}
        elif left < self.commit_min:
            res = {'ok': False, 'output': f'not committed: it is under {self.commit_min:.0f} s to the deadline'}
        else:
            r = self.git_inside('G="$1"; shift; "$G" add -A && "$G" -c user.name="$1" -c user.email="$2" commit -q '
                                '-m "$3" && "$G" log -1 --format=%H', f'{self.team} team',
                                f'm1-{self.team}@aetherwild.invalid', msg[:4000], timeout=600.0, before_deadline=True)
            out = (r.stdout + r.stderr).strip()
            res = {'ok': r.returncode == 0, 'commit': out.split('\n')[-1] if r.returncode == 0 and out else None,
                   'output': out[-2000:]}
        res['at'] = now().isoformat(timespec='seconds')
        self.c.write('local/m1-commit/result.json', json.dumps(res, indent=2) + '\n')
        self.log(f'commit request: {"committed " + str(res.get("commit")) if res["ok"] else "failed"}')

    # ---- notes ----
    def new_messages(self):
        """The files in local/m1-lead not named in a note before (the lead gives each message a new name)."""
        names = sorted(n for n in self.c.files('local/m1-lead') if n != 'brief.md' and not n.startswith('.'))
        read = set(self.state.get('messages_read') or [])
        new = [n for n in names if n not in read]
        if new:
            self.save(messages_read=sorted(read | set(new)))
        return new

    def note(self, reason, fresh):
        left = (self.deadline - now()).total_seconds() / 3600
        parts = ['This note is from your team\'s driver, the program that starts you again; it isn\'t from the '
                 f'lead. It is {local(now())}. Your deadline is {local(self.deadline)}, {left:.1f} hours from now.']
        tail = ''
        if reason == 'failed':
            t = read_own(self.state.get('last_log', ''))[-1500:]
            tail = KEYLIKE.sub('[hidden]', t).strip()
        gone = ' Every program you had running was stopped when it ended, so start again what you need.'
        parts.append({
            'ended': 'Your last run ended at the end of its turn.' + gone,
            'quick': 'Your last run ended within a few minutes.' + gone,
            'limit': 'Your last run stopped at a usage limit; it may have eased by now.' + gone,
            'failed': 'Your last run ended with an error.' + gone + (f' The end of its output:\n\n{tail}' if tail else ''),
            'lost': 'Your last run ended with an error.' + gone,
            'stalled': f'Your last run was stopped after {self.stall / 60:.0f} minutes with no output and no work, '
                       'along with every program you had running.',
            'refused': 'Devin\'s safety check refused one of your calls, which ended your last run'
                       + (f':\n\n{self.state.get("refused_call")}\n\n' if self.state.get('refused_call') else '. ')
                       + 'The check works to a short time limit, and when it is slow it refuses calls it allows at '
                       'other times. If the refused call is in a form your brief allows, run it again as it was; '
                       'if not, use a form your brief lists. Use your file tools for edits.' + gone,
            'round': 'The lead\'s round has ended. Every program you had running (servers, browsers, builds) was '
                     'stopped for it, so start again what you need.',
            'restart': 'The lead restarted you. Every program you had running was stopped.',
            'paused': 'The lead paused you, and you can go on now. Every program you had running was stopped.',
        }.get(reason, ''))
        msgs = self.new_messages()
        if msgs:
            parts.append('New from the lead, read it first: ' + ', '.join(f'local/m1-lead/{m}' for m in msgs) + '.')
        r = self.next_round()
        if r:
            parts.append(f'The next round ({r[1].get("name", "")}) starts {local(r[0])}. From then until the lead '
                         'says it has ended, you and all your programs are stopped, so commit before it.')
        if fresh:
            parts.append('Your earlier session couldn\'t be resumed, so this is a new one. Read your brief '
                         '(local/m1-lead/brief.md) and your notes first, then carry on.')
        parts.append(f'Carry on with the build from where you were: engine-tests/{self.team}/NOTES.md and your '
                     'brief say what is done and what is next. Commit whenever the build is in a good state; the '
                     'last commit before the deadline is your build.')
        return '\n\n'.join(p for p in parts if p)

    # ---- one run ----
    def run_once(self, n, prompt, resume):
        self.verify()
        args, text = self.command(n, prompt, resume)
        logf = os.path.join(self.dir, 'runs', f'run-{n}.log')
        write_own(os.path.join(self.dir, 'runs', f'prompt-{n}.md'), prompt)
        self.save(runs=n, last_log=logf, status='running', run_started=now().isoformat(timespec='seconds'))
        self.log(f'run {n} starts ({"resuming" if resume else "new session"})')
        self.proc = subprocess.Popen(args, cwd=self.clone, env=self.env(), stdin=subprocess.PIPE,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
        self.groups[self.proc.pid] = None
        self.track(self.proc.pid)
        pump = threading.Thread(target=self.pump, args=(self.proc.stdout, logf), daemon=True)
        pump.start()
        try:
            if text is not None:
                self.proc.stdin.write(text.encode('utf-8'))
        except BrokenPipeError:
            pass
        finally:
            try:
                self.proc.stdin.close()
            except BrokenPipeError:
                pass
        t0 = time.time()
        size, cpu0, since = -1, 0.0, time.time()
        why = None
        while True:
            try:   # wakes at the deadline itself, so the team can't commit after it
                self.proc.wait(timeout=min(self.poll, max(0.05, self.left())))
                break
            except subprocess.TimeoutExpired:
                pass
            if now() < self.deadline:
                try:
                    self.commit_request()
                except Exception as e:   # noqa: BLE001 - a bad request mustn't end the run
                    self.log(f'commit request failed: {e}')
            if now() >= self.deadline:
                why = 'deadline'
            elif self.control('stop'):
                why = 'stop'
            elif self.control('pause'):
                why = 'paused'
            elif self.control('restart'):
                os.remove(os.path.join(self.dir, 'restart'))
                why = 'restart'
            elif self.round_now():
                why = 'round'
            else:
                c = self.cpu_of(self.proc.pid)
                s = os.path.getsize(logf) if os.path.exists(logf) else 0
                if s != size or c - cpu0 >= 2:
                    size, cpu0, since = s, c, time.time()
                elif time.time() - since > self.stall:
                    why = 'stalled'
            if why:
                self.stop_team(why)
                break
        rc = self.proc.wait()
        if not why:   # whatever the run left running (servers, builds, its own helpers) goes with it
            self.stop_team('run ended')
        pump.join(timeout=10)
        self.proc = None
        took = time.time() - t0
        tail = read_own(logf)[-20000:]
        self.after_run(n, logf)
        self.save(last_exit=rc)
        if why:
            return why, took
        if self.tool == 'devin' and REFUSED in tail:
            self.save(refused_call=self.refused_call())
            return 'refused', took
        if rc != 0 and resume and took < self.quick and NO_SESSION.search(tail):
            return 'lost', took
        if LIMIT.search(tail) and (rc != 0 or took < self.quick):
            return 'limit', took
        if rc != 0:
            return 'failed', took
        return ('quick' if took < self.quick else 'ended'), took

    @staticmethod
    def pump(src, path):
        fd = src.fileno()
        with open(path, 'ab') as f:
            while True:
                try:
                    b = os.read(fd, 65536)
                except OSError:
                    break
                if not b:
                    break
                f.write(b)
                f.flush()

    def after_run(self, n, logf):
        """Finds the session a run used, for the next one."""
        if self.tool == 'codex' and not self.state.get('session'):
            for line in read_own(logf).split('\n')[:200]:   # its first event names the session
                try:
                    ev = json.loads(line)
                except ValueError:
                    continue
                if isinstance(ev, dict) and ev.get('type') == 'thread.started':
                    tid = ev.get('thread_id')
                    if isinstance(tid, str) and SESSION_ID.match(tid):
                        self.save(session=tid)
                    break
        elif self.tool == 'devin':
            sid = None
            rel = self.state.get('devin_export')
            raw = self.t.read(rel, 256 << 20) if rel else None
            if raw:
                try:
                    sid = json.loads(raw.decode('utf-8', 'replace')).get('session_id')
                except (ValueError, AttributeError):
                    sid = None
            if not (isinstance(sid, str) and SESSION_ID.match(sid)):
                sid = self.devin_new_session()
            if sid:
                self.save(session=sid)

    def refused_call(self):
        """The call Devin's check refused, from the run's export (as devin-loop.py reads it), or None."""
        rel = self.state.get('devin_export')
        raw = self.t.read(rel, 256 << 20) if rel else None
        try:
            for st in reversed(json.loads(raw.decode('utf-8', 'replace')).get('steps') or []):
                calls = {c.get('tool_call_id'): c for c in st.get('tool_calls') or []}
                for r in (st.get('observation') or {}).get('results') or []:
                    if 'Tool execution was rejected' in str(r.get('content', '')) and r.get('source_call_id') in calls:
                        c = calls[r['source_call_id']]
                        a = c.get('arguments') or {}
                        text = str(a['command']) if 'command' in a else f"{c.get('function_name')} {json.dumps(a)}"
                        return text[:1500]
        except (AttributeError, ValueError, TypeError):
            pass
        return None

    def devin_sessions(self):
        try:
            # outside the sandbox, so never in the clone, where Devin would read the team's own settings
            r = subprocess.run([NERDY, 'ai-accounts', 'devin', self.account, 'list', '--format', 'json'],
                               cwd=self.dir, env=self.env(), stdin=subprocess.DEVNULL, capture_output=True,
                               text=True, timeout=120)
            d = json.loads(r.stdout)
        except (OSError, ValueError, subprocess.TimeoutExpired):
            return None
        if r.returncode != 0 or not isinstance(d, list):
            return None
        return [s['id'] for s in d if isinstance(s, dict) and isinstance(s.get('id'), str) and SESSION_ID.match(s['id'])]

    def devin_new_session(self):
        ids = self.devin_sessions()
        if ids is None:
            return self.state.get('session')
        known = set(self.state.get('devin_known', []))
        new = [i for i in ids if i not in known]
        self.save(devin_known=sorted(known | set(ids)))
        return new[0] if len(new) == 1 else self.state.get('session')

    # ---- the tool's own files ----
    def tool_paths(self):
        if self.tool == 'claude':
            return [os.path.join(self.slot, n) for n in CLAUDE_TOOL_FILES]
        if self.tool == 'devin':
            return list(DEVIN_TOOL_FILES)
        if self.tool == 'kimi':
            try:
                return [os.path.join(KIMI_STATE, n) for n in sorted(os.listdir(KIMI_STATE)) if n not in KIMI_CHURN]
            except OSError:
                return []
        return []

    def tool_files(self):
        """{path: sha256, or what it is} for the tool files (tool_paths, folders walked, links not followed),
        and for a Claude slot the distinct sets of grants in .claude.json and its backups."""
        out = {}

        def one(p):
            if len(out) > 200000:
                return
            try:
                st = os.lstat(p)
            except OSError:
                return
            if stat.S_ISLNK(st.st_mode):
                out[p] = 'a link to ' + os.readlink(p)
            elif stat.S_ISDIR(st.st_mode):
                out[p] = 'a folder'
                try:
                    names = sorted(os.listdir(p))
                except OSError as e:
                    out[p] = f'a folder that can\'t be read ({e.strerror})'
                    return
                for n in names:
                    one(os.path.join(p, n))
            elif stat.S_ISREG(st.st_mode):
                raw = self.plain(p, None)
                out[p] = hashlib.sha256(raw).hexdigest() if raw is not None else 'a file that can\'t be read'
            else:
                out[p] = 'not a file or a folder'

        for p in self.tool_paths():
            one(p)
        if self.tool == 'claude':
            grants = set()
            files = [os.path.join(self.slot, '.claude.json')]
            try:
                b = os.path.join(self.slot, 'backups')
                files += [os.path.join(b, n) for n in sorted(os.listdir(b))]
            except OSError:
                pass
            for f in files:
                grants.add(self.claude_grants(self.plain(f, 64 << 20)))
            out['.claude.json and its backups: what they grant'] = sorted(grants)
        return out

    @staticmethod
    def plain(path, limit):
        """The bytes of a regular file (never through a link, never waiting on a pipe), or None."""
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        except OSError:
            return None
        try:
            st = os.fstat(fd)
            if not stat.S_ISREG(st.st_mode) or (limit is not None and st.st_size > limit):
                return None
            chunks = []
            while True:
                b = os.read(fd, 1 << 20)
                if not b:
                    return b''.join(chunks)
                chunks.append(b)
        except OSError:
            return None
        finally:
            os.close(fd)

    @staticmethod
    def claude_grants(raw):
        """A short hash of what a .claude.json grants: MCP servers and allowed tools, at its top and for each
        folder (the rest of it changes on every run)."""
        if raw is None:
            return 'none'
        try:
            d = json.loads(raw.decode('utf-8', 'replace'))
        except ValueError:
            return 'not JSON'
        if not isinstance(d, dict):
            return 'not a JSON object'
        pick = (lambda v: {k: v[k] for k in CLAUDE_GRANTS if v.get(k)} if isinstance(v, dict) else {})
        projects = d.get('projects') if isinstance(d.get('projects'), dict) else {}
        part = {'top': pick(d), 'projects': {k: pick(v) for k, v in projects.items() if pick(v)}}
        return hashlib.sha256(json.dumps(part, sort_keys=True).encode()).hexdigest()[:16]

    def tool_check(self):
        """Compares the tool files with tool-files-start.json and writes tool-files.json."""
        try:
            was = json.loads(read_own(os.path.join(self.dir, 'tool-files-start.json')) or 'null')
        except ValueError:
            was = None
        if not isinstance(was, dict):
            self.log('tool files: no record from the start to compare with')
            return
        cur = self.tool_files()
        changed = sorted(p for p in set(was) | set(cur) if was.get(p) != cur.get(p))
        write_own(os.path.join(self.dir, 'tool-files.json'),
                  json.dumps({'at': now().isoformat(timespec='seconds'),
                              'changed': [{'path': p, 'was': was.get(p), 'now': cur.get(p)} for p in changed]},
                             indent=2) + '\n')
        self.log(f'tool files: {len(changed)} changed since the start, listed in tool-files.json' if changed
                 else 'tool files: none changed since the start')

    # ---- the whole build ----
    def check(self):
        """Prints the first command and changes nothing: the state is put back as it was."""
        saved = json.dumps(self.state, indent=2) + '\n'
        try:
            args, text = self.command(0, '(the brief)', False)
            print(json.dumps({'args': args, 'stdin': 'the prompt' if text is not None else None,
                              'inside': self.inside()}, indent=2))
        finally:
            self.state = json.loads(saved)
            write_own(os.path.join(self.dir, 'state.json'), saved)

    def finish(self, why, name, status):
        try:
            self.stop_team(why)
        except Exception as e:   # noqa: BLE001 - the record comes whatever happened
            self.log(f'stopping the team failed: {e}')
        self.record(name)
        try:
            self.tool_check()
        except Exception as e:   # noqa: BLE001
            self.log(f'the tool files check failed: {e}')
        self.save(status=status)

    def main(self):
        try:
            os.setsid()   # a session of its own: nothing that ends the lead's shell or its group ends the driver
        except OSError:
            pass
        st = str(self.state.get('status') or '')
        self.log(f'driver starts: {self.team} ({self.tool} {self.account}), start {self.start.isoformat()}, '
                 f'deadline {self.deadline.isoformat()}')
        if st.startswith(('done', 'stopped')):
            self.log(f'the build has already ended ({st}); nothing to do')
            return
        reason = self.state.get('reason')
        if st:   # an earlier driver ran: whatever the team left running goes first
            self.stop_team('driver restarted')
            if st == 'running':   # it stopped mid-run
                reason = 'restart'
        if self.tool == 'devin' and 'devin_known' not in self.state:
            self.save(devin_known=self.devin_sessions() or [])
        while now() < self.start:
            if self.state.get('status') != 'waiting for the start':
                self.save(status='waiting for the start')
            if self.control('stop'):
                self.log('stopped by the lead before the start')
                self.save(status='stopped by the lead')
                return
            time.sleep(min(self.poll, max(0.2, (self.start - now()).total_seconds())))
        if not self.state.get('brief_in'):
            try:
                self.c.write('local/m1-lead/brief.md', read_own(self.brief))
                self.save(brief_in=True)
            except OSError as e:   # the first prompt is the brief itself, so the build can start anyway
                self.log(f'couldn\'t copy the brief into the clone: {e}')
            self.new_messages()   # whatever the lead put there before the start counts as read
        if not os.path.exists(os.path.join(self.dir, 'tool-files-start.json')):
            write_own(os.path.join(self.dir, 'tool-files-start.json'), json.dumps(self.tool_files(), indent=2) + '\n')
        n = int(self.state.get('runs', 0))
        strikes = int(self.state.get('strikes', 0))
        resume_fails = int(self.state.get('resume_fails', 0))
        refusals = int(self.state.get('refusals', 0))
        fresh = bool(self.state.get('fresh', False))
        while True:
            if now() >= self.deadline:
                self.finish('deadline', 'deadline', 'done: deadline')
                return
            if self.control('stop'):
                self.finish('stop', 'stopped', 'stopped by the lead')
                return
            try:
                self.commit_request()
            except Exception as e:   # noqa: BLE001
                self.log(f'commit request failed: {e}')
            r = self.round_now()
            if r or self.control('pause'):
                st = 'round' if r else 'paused'
                if self.state.get('status') != st:
                    self.stop_team(st)
                    self.log(f'waiting: {"round " + str(r.get("name")) if r else "paused by the lead"}')
                    self.save(status=st)
                reason = st
                self.nap(self.poll)
                continue
            wait_until = self.state.get('wait_until')
            try:
                wait_left = (parse_time(str(wait_until)) - now()).total_seconds() if wait_until else 0.0
            except ValueError:   # a wait that doesn't read as a time is over
                wait_left = 0.0
            if wait_left > 0:
                if self.state.get('status') != 'backing off':
                    self.save(status='backing off')
                self.nap(min(self.poll, max(0.2, wait_left)))
                continue
            n += 1
            first = n == 1
            prompt = read_own(self.brief) if first else self.note(reason, fresh)
            resume = not first and not fresh and (bool(self.state.get('session')) or self.tool == 'kimi')
            if fresh:
                self.save(session=None)
            try:
                reason, took = self.run_once(n, prompt, resume)
            except Exception as e:   # noqa: BLE001 - a setup step failed (codex-off, the switches): try again
                self.log(f'run {n} couldn\'t start: {e}')
                reason, took = 'failed', 0.0
                if self.proc:
                    self.stop_team('a run that couldn\'t start')
                    self.proc = None
            self.log(f'run {n} ended: {reason} after {took / 60:.1f} min')
            # a resume that keeps failing gets a fresh session
            if resume and reason in ('failed', 'lost') and took < self.quick:
                resume_fails += 1
            elif reason != 'limit':
                resume_fails = 0
            fresh = reason == 'lost' or resume_fails >= 2
            if fresh:
                resume_fails = 0
                self.log('the session can\'t be resumed; the next run starts a fresh one')
            # a refusal goes straight on, unless it is the third quick one in a row
            refusals = refusals + 1 if reason == 'refused' and took < self.quick else 0
            if (reason in ('quick', 'limit', 'failed', 'lost') or refusals >= 3) and took < self.quick:
                pause = self.backoff[min(strikes, len(self.backoff) - 1)]
                strikes += 1
                self.save(wait_until=(now() + dt.timedelta(seconds=pause)).isoformat(timespec='seconds'))
                self.log(f'waiting {pause / 60:.1f} min before run {n + 1}')
            else:
                strikes = 0
                self.save(wait_until=None)
            self.save(reason=reason, strikes=strikes, resume_fails=resume_fails, fresh=fresh, refusals=refusals,
                      status='between runs')


if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] in ('-h', '--help'):
        print(__doc__)
        sys.exit(0 if len(sys.argv) >= 2 else 64)
    d = Driver(sys.argv[1])
    if '--check' in sys.argv[2:]:
        d.check()
    else:
        d.main()
