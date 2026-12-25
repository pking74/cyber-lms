function createInitialState() {
  return {
    hostname: 'WIN-SOC-01',
    cwd: 'C:\\Users\\Analyst',
    processes: [
      { Id: 412, ProcessName: 'lsass', CPU: 14.2, WorkingSetMB: 32 },
      { Id: 1084, ProcessName: 'svchost', CPU: 42.7, WorkingSetMB: 88 },
      { Id: 2290, ProcessName: 'MsMpEng', CPU: 128.4, WorkingSetMB: 214 },
      { Id: 3416, ProcessName: 'pwsh', CPU: 3.1, WorkingSetMB: 74 },
      { Id: 4812, ProcessName: 'sysmon64', CPU: 19.6, WorkingSetMB: 41 }
    ],
    services: [
      { Name: 'WinDefend', Status: 'Running', DisplayName: 'Microsoft Defender Antivirus Service', StartType: 'Automatic' },
      { Name: 'EventLog', Status: 'Running', DisplayName: 'Windows Event Log', StartType: 'Automatic' },
      { Name: 'Sysmon64', Status: 'Running', DisplayName: 'System Monitor Service', StartType: 'Automatic' },
      { Name: 'Spooler', Status: 'Stopped', DisplayName: 'Print Spooler', StartType: 'Disabled' },
      { Name: 'RemoteRegistry', Status: 'Stopped', DisplayName: 'Remote Registry', StartType: 'Disabled' },
      { Name: 'WinRM', Status: 'Running', DisplayName: 'Windows Remote Management', StartType: 'Manual' }
    ],
    files: {
      'c:\\logs\\security-alerts.log': [
        '2026-12-25 14:04:11 [INFO]  EventID=4624 Successful logon: Analyst (LogonType 10)',
        '2026-12-25 14:08:53 [WARN]  EventID=4625 Failed logon: Administrator from 203.0.113.42',
        '2026-12-25 14:09:02 [WARN]  EventID=4625 Failed logon: Administrator from 203.0.113.42',
        '2026-12-25 14:11:19 [ALERT] EventID=4688 Encoded PowerShell command blocked by AMSI'
      ].join('\n'),
      'c:\\users\\analyst\\readme.txt': 'WIN-SOC-01 Triage Host\nInspect processes, Running services, C:\\Logs\\security-alerts.log, and SIEM connectivity on port 514.'
    },
    flags: {
      ranGetProcess: false,
      filteredRunningServices: false,
      readSecurityLog: false,
      testedSiemNet: false
    },
    evidence: {}
  };
}

function formatObjects(items) {
  if (!Array.isArray(items) || items.length === 0) return '(no matching objects)';
  const keys = Object.keys(items[0]);
  const widths = keys.map(k => Math.max(k.length, ...items.map(it => String(it[k] ?? '').length)) + 3);
  const row = vals => vals.map((v, i) => String(v ?? '').padEnd(widths[i], ' ')).join('').trimEnd();
  return [row(keys), row(keys.map(k => '-'.repeat(k.length))), ...items.map(it => row(keys.map(k => it[k])))].join('\n');
}

function tokenize(str) {
  const out = [];
  let cur = '';
  let q = null;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (q) {
      if (ch === q) q = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      q = ch;
    } else if (/\s/.test(ch)) {
      if (cur) { out.push(cur); cur = ''; }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function execute(state, rawCmd) {
  const cmd = (rawCmd || '').trim();
  if (!cmd) return { output: '', clear: false };
  const lowerAll = cmd.toLowerCase();
  if (['clear', 'cls', 'clear-host'].includes(lowerAll)) return { output: '', clear: true };

  const stages = cmd.split('|').map(s => s.trim()).filter(Boolean);
  let pipelineObjects = null;
  let textOutput = null;

  for (let sIdx = 0; sIdx < stages.length; sIdx++) {
    const tokens = tokenize(stages[sIdx]);
    if (!tokens.length) continue;
    const cmdlet = tokens[0].toLowerCase();
    const args = tokens.slice(1);

    if (cmdlet === 'get-help' || cmdlet === 'help') {
      return {
        output: [
          'PowerShell 7.4 Simulated Lab (WIN-SOC-01) — Supported Cmdlets:',
          '  Get-Process (gps)',
          '  Get-Service (gsv)',
          '  Get-ChildItem [path] (gci, ls, dir)',
          '  Get-Content <path> (gc, cat)',
          '  Where-Object <Prop> -eq <Value> (where, ?)',
          '  Select-Object <Prop1, Prop2> (select)',
          '  Test-NetConnection <host> [-Port <port>] (tnc)',
          '  Clear-Host (cls, clear) | Get-Help'
        ].join('\n')
      };
    }

    if (cmdlet === 'get-process' || cmdlet === 'gps') {
      state.flags.ranGetProcess = true;
      state.evidence['pwsh-get-process'] = cmd;
      pipelineObjects = state.processes.map(p => ({ ...p }));
      continue;
    }

    if (cmdlet === 'get-service' || cmdlet === 'gsv') {
      pipelineObjects = state.services.map(s => ({ ...s }));
      continue;
    }

    if (['get-childitem', 'gci', 'ls', 'dir'].includes(cmdlet)) {
      const target = (args[0] || state.cwd).toLowerCase().replace(/\\+$/, '');
      const entries = Object.keys(state.files)
        .filter(k => k.startsWith(target === 'c:\\logs' ? 'c:\\logs\\' : 'c:\\'))
        .map(k => ({ Mode: '-a---', Length: state.files[k].length, FullName: k }));
      pipelineObjects = entries;
      continue;
    }

    if (['get-content', 'gc', 'cat'].includes(cmdlet)) {
      const target = (args[0] || '').toLowerCase();
      if (!target) return { output: 'Get-Content : Cannot bind argument to parameter Path.', isError: true };
      const content = state.files[target];
      if (!content) return { output: `Get-Content : Cannot find path '${args[0]}' because it does not exist.`, isError: true };
      if (target === 'c:\\logs\\security-alerts.log') {
        state.flags.readSecurityLog = true;
        state.evidence['pwsh-read-log'] = cmd;
      }
      textOutput = content;
      pipelineObjects = null;
      continue;
    }

    if (['where-object', 'where', '?'].includes(cmdlet)) {
      if (!Array.isArray(pipelineObjects)) return { output: 'Where-Object requires piped objects (e.g. Get-Service | Where-Object Status -eq Running)', isError: true };
      // Support both simplified syntax (Status -eq Running) and scriptblock ({ $_.Status -eq 'Running' })
      const joined = args.join(' ').replace(/[{}]/g, '').replace(/\$_\./g, '').trim();
      const match = joined.match(/^(\w+)\s+-(eq|ne|like|gt|lt)\s+['"]?([^'"]+)['"]?$/i);
      if (!match) return { output: 'Where-Object syntax example: Where-Object Status -eq Running', isError: true };
      const [, propRaw, op, valRaw] = match;
      pipelineObjects = pipelineObjects.filter(obj => {
        const key = Object.keys(obj).find(k => k.toLowerCase() === propRaw.toLowerCase());
        if (!key) return false;
        const actual = String(obj[key]);
        if (op.toLowerCase() === 'eq') return actual.toLowerCase() === valRaw.toLowerCase();
        if (op.toLowerCase() === 'ne') return actual.toLowerCase() !== valRaw.toLowerCase();
        if (op.toLowerCase() === 'like') return actual.toLowerCase().includes(valRaw.replace(/\*/g, '').toLowerCase());
        if (op.toLowerCase() === 'gt') return Number(actual) > Number(valRaw);
        if (op.toLowerCase() === 'lt') return Number(actual) < Number(valRaw);
        return false;
      });
      if (lowerAll.includes('get-service') && propRaw.toLowerCase() === 'status' && valRaw.toLowerCase() === 'running') {
        state.flags.filteredRunningServices = true;
        state.evidence['pwsh-filter-service'] = cmd;
      }
      continue;
    }

    if (['select-object', 'select'].includes(cmdlet)) {
      if (!Array.isArray(pipelineObjects)) return { output: 'Select-Object requires piped objects.', isError: true };
      const props = args.join(' ').split(/[,\s]+/).filter(p => p && !p.startsWith('-'));
      pipelineObjects = pipelineObjects.map(obj => {
        const next = {};
        for (const p of props) {
          const key = Object.keys(obj).find(k => k.toLowerCase() === p.toLowerCase());
          if (key) next[key] = obj[key];
        }
        return next;
      });
      continue;
    }

    if (['test-netconnection', 'tnc'].includes(cmdlet)) {
      const host = args.find(a => !a.startsWith('-')) || 'localhost';
      const pIdx = args.findIndex(a => a.toLowerCase() === '-port');
      const port = pIdx !== -1 && args[pIdx + 1] ? Number(args[pIdx + 1]) : 443;
      const reachable = host.toLowerCase().includes('siem.internal.local') || host === 'localhost';
      if (host.toLowerCase().includes('siem.internal.local') && port === 514) {
        state.flags.testedSiemNet = true;
        state.evidence['pwsh-test-net'] = cmd;
      }
      textOutput = [
        `ComputerName     : ${host}`,
        `RemoteAddress    : ${reachable ? '10.20.99.50' : '203.0.113.1'}`,
        `RemotePort       : ${port}`,
        `InterfaceAlias   : Ethernet0`,
        `SourceAddress    : 10.20.4.25`,
        `TcpTestSucceeded : ${reachable ? 'True' : 'False'}`
      ].join('\n');
      pipelineObjects = null;
      continue;
    }

    return { output: `${tokens[0]} : The term '${tokens[0]}' is not recognized as a cmdlet. Type 'Get-Help' for supported cmdlets.`, isError: true };
  }

  if (textOutput != null) return { output: textOutput };
  if (pipelineObjects != null) return { output: formatObjects(pipelineObjects) };
  return { output: '' };
}

function evaluateCheckpoints(state) {
  return {
    'pwsh-get-process': { passed: Boolean(state.flags.ranGetProcess), evidence: state.evidence['pwsh-get-process'] || null },
    'pwsh-filter-service': { passed: Boolean(state.flags.filteredRunningServices), evidence: state.evidence['pwsh-filter-service'] || null },
    'pwsh-read-log': { passed: Boolean(state.flags.readSecurityLog), evidence: state.evidence['pwsh-read-log'] || null },
    'pwsh-test-net': { passed: Boolean(state.flags.testedSiemNet), evidence: state.evidence['pwsh-test-net'] || null }
  };
}

module.exports = { createInitialState, execute, evaluateCheckpoints };
