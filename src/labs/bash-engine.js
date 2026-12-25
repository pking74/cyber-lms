function createInitialState() {
  return {
    cwd: '/home/analyst',
    user: 'analyst',
    fs: {
      '/': { type: 'dir', mode: '755' },
      '/home': { type: 'dir', mode: '755' },
      '/home/analyst': { type: 'dir', mode: '750' },
      '/home/analyst/README.txt': {
        type: 'file',
        mode: '644',
        content: 'Welcome to sec-jumpbox.\nYour task: inspect /var/log/auth.log for Failed SSH attempts, create ~/incident, and lock down ~/incident/notes.txt to 600.\n'
      },
      '/var': { type: 'dir', mode: '755' },
      '/var/log': { type: 'dir', mode: '755' },
      '/var/log/auth.log': {
        type: 'file',
        mode: '640',
        content: [
          'Dec 25 14:01:12 sec-jumpbox sshd[1820]: Accepted publickey for analyst from 10.20.4.15 port 54120 ssh2',
          'Dec 25 14:09:44 sec-jumpbox sshd[2041]: Failed password for invalid user admin from 203.0.113.42 port 49812 ssh2',
          'Dec 25 14:09:47 sec-jumpbox sshd[2043]: Failed password for invalid user root from 203.0.113.42 port 49819 ssh2',
          'Dec 25 14:09:51 sec-jumpbox sshd[2045]: Failed password for invalid user deploy from 203.0.113.42 port 49825 ssh2',
          'Dec 25 14:10:02 sec-jumpbox sshd[2051]: Failed password for root from 198.51.100.77 port 51204 ssh2',
          'Dec 25 14:12:30 sec-jumpbox sudo:  analyst : TTY=pts/0 ; PWD=/home/analyst ; USER=root ; COMMAND=/usr/bin/journalctl -n 20'
        ].join('\n') + '\n'
      },
      '/var/log/nginx-access.log': {
        type: 'file',
        mode: '644',
        content: [
          '10.20.4.15 - - [25/Dec/2026:14:02:11 +0000] "GET /health HTTP/1.1" 200 15',
          '203.0.113.42 - - [25/Dec/2026:14:09:30 +0000] "GET /.env HTTP/1.1" 404 162'
        ].join('\n') + '\n'
      },
      '/etc': { type: 'dir', mode: '755' },
      '/etc/hostname': { type: 'file', mode: '644', content: 'sec-jumpbox\n' }
    },
    flags: {
      listedLogs: false,
      greppedFailed: false
    },
    evidence: {}
  };
}

function resolvePath(cwd, target) {
  if (!target || target === '~') return '/home/analyst';
  let p = target.startsWith('~/') ? '/home/analyst/' + target.slice(2) : target;
  if (!p.startsWith('/')) p = (cwd === '/' ? '' : cwd) + '/' + p;
  const parts = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return '/' + parts.join('/');
}

function parentDir(p) {
  if (p === '/') return '/';
  const idx = p.lastIndexOf('/');
  return idx <= 0 ? '/' : p.slice(0, idx);
}

function modeToRwx(mode, isDir) {
  const map = { '0': '---', '1': '--x', '2': '-w-', '3': '-wx', '4': 'r--', '5': 'r-x', '6': 'rw-', '7': 'rwx' };
  const m = String(mode).padStart(3, '0').slice(-3);
  return (isDir ? 'd' : '-') + (map[m[0]] || '---') + (map[m[1]] || '---') + (map[m[2]] || '---');
}

function tokenize(segment) {
  const tokens = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) { tokens.push(cur); cur = ''; }
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function execSingle(state, tokens, stdin, fullCmd) {
  const bin = tokens[0];
  const args = tokens.slice(1);

  if (bin === 'help') {
    return {
      output: [
        'Bash Simulated Lab — Supported Commands:',
        '  pwd, cd <dir>, ls [-la] [path], cat <file>, grep [-i|-c] <pattern> [file]',
        '  mkdir <dir>, touch <file>, chmod <mode> <file>, find [path] [-name <pat>]',
        '  wc [-l|-w|-c] [file], whoami, ps, echo <text>, clear, help',
        '  Supports pipes: e.g. grep Failed /var/log/auth.log | wc -l'
      ].join('\n')
    };
  }
  if (bin === 'pwd') return { output: state.cwd };
  if (bin === 'whoami') return { output: state.user };
  if (bin === 'echo') return { output: args.join(' ') };
  if (bin === 'ps') {
    return {
      output: [
        '  PID TTY          TIME CMD',
        '  412 ?        00:00:01 sshd',
        ' 1820 pts/0    00:00:00 bash',
        ' 2104 pts/0    00:00:00 ps'
      ].join('\n')
    };
  }

  if (bin === 'cd') {
    const dest = resolvePath(state.cwd, args[0] || '~');
    const entry = state.fs[dest];
    if (!entry) return { output: `bash: cd: ${args[0]}: No such file or directory`, isError: true };
    if (entry.type !== 'dir') return { output: `bash: cd: ${args[0]}: Not a directory`, isError: true };
    state.cwd = dest;
    return { output: '' };
  }

  if (bin === 'ls') {
    const flags = args.filter(a => a.startsWith('-')).join('');
    const paths = args.filter(a => !a.startsWith('-'));
    const target = resolvePath(state.cwd, paths[0] || state.cwd);
    const entry = state.fs[target];
    if (!entry) return { output: `ls: cannot access '${paths[0]}': No such file or directory`, isError: true };
    if (target === '/var/log') {
      state.flags.listedLogs = true;
      state.evidence['bash-list-logs'] = fullCmd;
    }
    const longFmt = flags.includes('l');
    if (entry.type === 'file') {
      const name = target.split('/').pop();
      return { output: longFmt ? `${modeToRwx(entry.mode, false)} 1 analyst analyst ${(entry.content || '').length} Dec 25 14:15 ${name}` : name };
    }
    const prefix = target === '/' ? '/' : target + '/';
    const children = Object.keys(state.fs)
      .filter(k => k !== target && k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
      .sort();
    if (!longFmt) return { output: children.map(c => c.slice(prefix.length)).join('  ') };
    return {
      output: children.map(c => {
        const e = state.fs[c];
        const size = e.type === 'dir' ? 4096 : (e.content || '').length;
        return `${modeToRwx(e.mode, e.type === 'dir')} 1 analyst analyst ${String(size).padStart(5, ' ')} Dec 25 14:15 ${c.slice(prefix.length)}`;
      }).join('\n')
    };
  }

  if (bin === 'cat') {
    if (!args.length && stdin != null) return { output: stdin };
    const out = [];
    for (const a of args) {
      const p = resolvePath(state.cwd, a);
      const e = state.fs[p];
      if (!e) return { output: `cat: ${a}: No such file or directory`, isError: true };
      if (e.type === 'dir') return { output: `cat: ${a}: Is a directory`, isError: true };
      out.push((e.content || '').replace(/\n$/, ''));
    }
    return { output: out.join('\n') };
  }

  if (bin === 'grep') {
    const flags = args.filter(a => a.startsWith('-')).join('');
    const rest = args.filter(a => !a.startsWith('-'));
    const pattern = rest[0];
    if (!pattern) return { output: 'usage: grep [-i|-c] <pattern> [file]', isError: true };
    let text = stdin;
    let filePath = null;
    if (rest[1]) {
      filePath = resolvePath(state.cwd, rest[1]);
      const e = state.fs[filePath];
      if (!e || e.type !== 'file') return { output: `grep: ${rest[1]}: No such file`, isError: true };
      text = e.content || '';
    }
    if (text == null) return { output: 'grep: missing input file or pipe', isError: true };
    const re = new RegExp(pattern, flags.includes('i') ? 'i' : '');
    const matches = text.split('\n').filter(line => line && re.test(line));
    if (pattern.toLowerCase().includes('failed') && (filePath === '/var/log/auth.log' || fullCmd.includes('auth.log'))) {
      state.flags.greppedFailed = true;
      state.evidence['bash-grep-failed'] = fullCmd;
    }
    if (flags.includes('c')) return { output: String(matches.length) };
    return { output: matches.join('\n') };
  }

  if (bin === 'mkdir') {
    const dirArg = args.find(a => !a.startsWith('-'));
    if (!dirArg) return { output: 'mkdir: missing operand', isError: true };
    const p = resolvePath(state.cwd, dirArg);
    if (state.fs[p]) return { output: `mkdir: cannot create directory '${dirArg}': File exists`, isError: true };
    const par = parentDir(p);
    if (!state.fs[par] || state.fs[par].type !== 'dir') return { output: `mkdir: cannot create directory '${dirArg}': No such file or directory`, isError: true };
    state.fs[p] = { type: 'dir', mode: '755' };
    if (p === '/home/analyst/incident') state.evidence['bash-mkdir-incident'] = fullCmd;
    return { output: '' };
  }

  if (bin === 'touch') {
    const fileArg = args[0];
    if (!fileArg) return { output: 'touch: missing file operand', isError: true };
    const p = resolvePath(state.cwd, fileArg);
    const par = parentDir(p);
    if (!state.fs[par] || state.fs[par].type !== 'dir') return { output: `touch: cannot touch '${fileArg}': No such file or directory`, isError: true };
    if (!state.fs[p]) state.fs[p] = { type: 'file', mode: '644', content: '' };
    return { output: '' };
  }

  if (bin === 'chmod') {
    const [mode, fileArg] = args;
    if (!mode || !fileArg || !/^[0-7]{3,4}$/.test(mode)) return { output: 'usage: chmod <octal-mode> <file> (e.g. chmod 600 incident/notes.txt)', isError: true };
    const p = resolvePath(state.cwd, fileArg);
    if (!state.fs[p]) return { output: `chmod: cannot access '${fileArg}': No such file or directory`, isError: true };
    state.fs[p].mode = mode.slice(-3);
    if (p === '/home/analyst/incident/notes.txt' && state.fs[p].mode === '600') {
      state.evidence['bash-secure-file'] = fullCmd;
    }
    return { output: '' };
  }

  if (bin === 'find') {
    const start = args[0] && !args[0].startsWith('-') ? resolvePath(state.cwd, args[0]) : state.cwd;
    const nameIdx = args.indexOf('-name');
    const pat = nameIdx !== -1 ? args[nameIdx + 1] : null;
    const regex = pat ? new RegExp('^' + pat.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$') : null;
    const hits = Object.keys(state.fs)
      .filter(k => k === start || k.startsWith(start === '/' ? '/' : start + '/'))
      .filter(k => !regex || regex.test(k.split('/').pop()))
      .sort();
    return { output: hits.join('\n') };
  }

  if (bin === 'wc') {
    const flags = args.filter(a => a.startsWith('-')).join('');
    const fileArg = args.find(a => !a.startsWith('-'));
    let text = stdin;
    if (fileArg) {
      const p = resolvePath(state.cwd, fileArg);
      const e = state.fs[p];
      if (!e || e.type !== 'file') return { output: `wc: ${fileArg}: No such file`, isError: true };
      text = e.content || '';
    }
    if (text == null) return { output: 'wc: missing input', isError: true };
    const lines = text ? text.split('\n').filter((l, i, arr) => i < arr.length - 1 || l !== '').length : 0;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const bytes = text.length;
    if (flags.includes('l')) return { output: String(lines) };
    if (flags.includes('w')) return { output: String(words) };
    if (flags.includes('c')) return { output: String(bytes) };
    return { output: `  ${lines}   ${words}  ${bytes}${fileArg ? ' ' + fileArg : ''}` };
  }

  return { output: `bash: ${bin}: command not found (type 'help')`, isError: true };
}

function execute(state, rawCmd) {
  const cmd = (rawCmd || '').trim();
  if (!cmd) return { output: '', clear: false };
  if (cmd === 'clear') return { output: '', clear: true };

  const stages = cmd.split('|').map(s => s.trim()).filter(Boolean);
  let stdin = null;
  let lastRes = { output: '' };
  for (const stage of stages) {
    const tokens = tokenize(stage);
    if (!tokens.length) continue;
    lastRes = execSingle(state, tokens, stdin, cmd);
    if (lastRes.isError) return lastRes;
    stdin = lastRes.output;
  }
  return lastRes;
}

function evaluateCheckpoints(state) {
  const hasIncident = Boolean(state.fs['/home/analyst/incident'] && state.fs['/home/analyst/incident'].type === 'dir');
  const notes = state.fs['/home/analyst/incident/notes.txt'];
  const securedNotes = Boolean(notes && notes.type === 'file' && notes.mode === '600');
  return {
    'bash-list-logs': { passed: Boolean(state.flags.listedLogs), evidence: state.evidence['bash-list-logs'] || null },
    'bash-grep-failed': { passed: Boolean(state.flags.greppedFailed), evidence: state.evidence['bash-grep-failed'] || null },
    'bash-mkdir-incident': { passed: hasIncident, evidence: state.evidence['bash-mkdir-incident'] || (hasIncident ? 'mkdir incident' : null) },
    'bash-secure-file': { passed: securedNotes, evidence: state.evidence['bash-secure-file'] || (securedNotes ? 'chmod 600 incident/notes.txt' : null) }
  };
}

module.exports = { createInitialState, execute, evaluateCheckpoints };
