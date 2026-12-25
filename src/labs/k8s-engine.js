const crypto = require('crypto');

function randSuffix(len = 5) {
  const chars = 'bcdfghjklmnpqrstvwxz2456789';
  let out = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return out;
}

function createInitialState() {
  return {
    namespace: 'cyb400-readiness',
    nodes: [
      { name: 'control-plane-01', status: 'Ready', roles: 'control-plane', age: '14d', version: 'v1.37.2', ip: '10.240.0.10', os: 'Ubuntu 24.04.2 LTS', kernel: '6.8.0-51-generic', runtime: 'containerd://2.0.2', cpu: '4', mem: '8Gi' },
      { name: 'worker-01', status: 'Ready', roles: 'worker', age: '14d', version: 'v1.37.2', ip: '10.240.0.11', os: 'Ubuntu 24.04.2 LTS', kernel: '6.8.0-51-generic', runtime: 'containerd://2.0.2', cpu: '4', mem: '8Gi' },
      { name: 'worker-02', status: 'Ready', roles: 'worker', age: '14d', version: 'v1.37.2', ip: '10.240.0.12', os: 'Ubuntu 24.04.2 LTS', kernel: '6.8.0-51-generic', runtime: 'containerd://2.0.2', cpu: '4', mem: '8Gi' }
    ],
    deployments: [
      { name: 'web-gateway', namespace: 'cyb400-readiness', replicas: 2, rsName: 'web-gateway-7d8f9c6b4', image: 'registry.cyb400.local/web-gateway:1.4.2', age: '2d' },
      { name: 'audit-logger', namespace: 'cyb400-readiness', replicas: 1, rsName: 'audit-logger-5c9b4d8f2', image: 'registry.cyb400.local/audit-logger:2.1.0', age: '2d' }
    ],
    pods: [
      { name: 'web-gateway-7d8f9c6b4-k9m2p', namespace: 'cyb400-readiness', deploy: 'web-gateway', ready: '1/1', status: 'Running', restarts: 0, age: '2d', ip: '10.244.1.14', node: 'worker-01', image: 'registry.cyb400.local/web-gateway:1.4.2' },
      { name: 'web-gateway-7d8f9c6b4-r4v7x', namespace: 'cyb400-readiness', deploy: 'web-gateway', ready: '1/1', status: 'Running', restarts: 0, age: '2d', ip: '10.244.2.19', node: 'worker-02', image: 'registry.cyb400.local/web-gateway:1.4.2' },
      { name: 'audit-logger-5c9b4d8f2-q8n5z', namespace: 'cyb400-readiness', deploy: 'audit-logger', ready: '1/1', status: 'Running', restarts: 0, age: '2d', ip: '10.244.1.22', node: 'worker-01', image: 'registry.cyb400.local/audit-logger:2.1.0' },
      { name: 'kube-apiserver-control-plane-01', namespace: 'kube-system', deploy: null, ready: '1/1', status: 'Running', restarts: 0, age: '14d', ip: '10.240.0.10', node: 'control-plane-01', image: 'registry.k8s.io/kube-apiserver:v1.37.2' },
      { name: 'etcd-control-plane-01', namespace: 'kube-system', deploy: null, ready: '1/1', status: 'Running', restarts: 0, age: '14d', ip: '10.240.0.10', node: 'control-plane-01', image: 'registry.k8s.io/etcd:3.5.17-0' },
      { name: 'kube-scheduler-control-plane-01', namespace: 'kube-system', deploy: null, ready: '1/1', status: 'Running', restarts: 0, age: '14d', ip: '10.240.0.10', node: 'control-plane-01', image: 'registry.k8s.io/kube-scheduler:v1.37.2' },
      { name: 'kube-controller-manager-control-plane-01', namespace: 'kube-system', deploy: null, ready: '1/1', status: 'Running', restarts: 0, age: '14d', ip: '10.240.0.10', node: 'control-plane-01', image: 'registry.k8s.io/kube-controller-manager:v1.37.2' },
      { name: 'calico-node-7x4lp', namespace: 'kube-system', deploy: null, ready: '1/1', status: 'Running', restarts: 0, age: '14d', ip: '10.240.0.11', node: 'worker-01', image: 'docker.io/calico/node:v3.29.1' },
      { name: 'coredns-6f6b679f8f-2t9mw', namespace: 'kube-system', deploy: null, ready: '1/1', status: 'Running', restarts: 0, age: '14d', ip: '10.244.1.2', node: 'worker-01', image: 'registry.k8s.io/coredns/coredns:v1.11.3' }
    ],
    services: [
      { name: 'kubernetes', namespace: 'default', type: 'ClusterIP', clusterIp: '10.96.0.1', externalIp: '<none>', ports: '443/TCP', age: '14d' },
      { name: 'web-gateway-svc', namespace: 'cyb400-readiness', type: 'ClusterIP', clusterIp: '10.96.42.18', externalIp: '<none>', ports: '8080/TCP', age: '2d' },
      { name: 'audit-logger-svc', namespace: 'cyb400-readiness', type: 'ClusterIP', clusterIp: '10.96.88.5', externalIp: '<none>', ports: '9000/TCP', age: '2d' }
    ],
    events: [
      { type: 'Normal', reason: 'RegisteredNode', object: 'node/worker-01', message: 'Node worker-01 event: Registered Node worker-01 in Controller' },
      { type: 'Normal', reason: 'ScalingReplicaSet', object: 'deployment/web-gateway', message: 'Scaled up replica set web-gateway-7d8f9c6b4 to 2' }
    ],
    flags: {
      inspectedNodes: false,
      describedWorker: false,
      inspectedAllPods: false,
      scaledWebGateway: false,
      triggeredSelfHeal: false
    },
    evidence: {}
  };
}

function pad(str, len) {
  const s = String(str ?? '');
  return s.length >= len ? s + ' ' : s + ' '.repeat(len - s.length);
}

function formatTable(headers, rows) {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map(r => String(r[i] ?? '').length)) + 3
  );
  const line = cols => cols.map((c, i) => pad(c, widths[i])).join('').trimEnd();
  return [line(headers), ...rows.map(line)].join('\n');
}

function pickWorkerNode(pods) {
  const w1 = pods.filter(p => p.node === 'worker-01' && p.namespace === 'cyb400-readiness').length;
  const w2 = pods.filter(p => p.node === 'worker-02' && p.namespace === 'cyb400-readiness').length;
  return w1 <= w2 ? 'worker-01' : 'worker-02';
}

function nextPodIp(node) {
  const third = node === 'worker-01' ? 1 : 2;
  const fourth = 30 + Math.floor(Math.random() * 200);
  return `10.244.${third}.${fourth}`;
}

function reconcileDeploy(state, deploy) {
  const current = state.pods.filter(p => p.deploy === deploy.name && p.namespace === deploy.namespace);
  const created = [];
  const removed = [];
  while (current.length < deploy.replicas) {
    const node = pickWorkerNode(state.pods);
    const pod = {
      name: `${deploy.rsName}-${randSuffix(5)}`,
      namespace: deploy.namespace,
      deploy: deploy.name,
      ready: '1/1',
      status: 'Running',
      restarts: 0,
      age: '2s',
      ip: nextPodIp(node),
      node,
      image: deploy.image
    };
    state.pods.push(pod);
    current.push(pod);
    created.push(pod);
    state.events.push({
      type: 'Normal',
      reason: 'SuccessfulCreate',
      object: `replicaset/${deploy.rsName}`,
      message: `Created pod: ${pod.name} -> Scheduled to ${node}`
    });
  }
  while (current.length > deploy.replicas) {
    const victim = current.pop();
    const idx = state.pods.indexOf(victim);
    if (idx !== -1) state.pods.splice(idx, 1);
    removed.push(victim);
    state.events.push({
      type: 'Normal',
      reason: 'SuccessfulDelete',
      object: `replicaset/${deploy.rsName}`,
      message: `Deleted pod: ${victim.name}`
    });
  }
  return { created, removed };
}

function execute(state, rawCmd) {
  const cmd = (rawCmd || '').trim();
  if (!cmd) return { output: '', clear: false };

  const tokens = cmd.split(/\s+/);
  const bin = tokens[0].toLowerCase();

  if (bin === 'clear') return { output: '', clear: true };
  if (bin === 'help') {
    return {
      output: [
        'CYB 400 Kubernetes Simulated Cluster (v1.37.2-sim) — Supported Commands:',
        '  kubectl get nodes [-o wide]',
        '  kubectl get pods [-A | -n kube-system] [-o wide]',
        '  kubectl get deploy | rs | svc | all [-A]',
        '  kubectl describe node <name> | pod <name> | deploy <name>',
        '  kubectl scale deploy <name> --replicas=<N>',
        '  kubectl delete pod <name>',
        '  kubectl logs <pod-name>',
        '  kubectl cluster-info | kubectl version',
        '  clear | help'
      ].join('\n')
    };
  }

  if (bin !== 'kubectl' && bin !== 'k') {
    return { output: `bash: ${tokens[0]}: command not found (try 'kubectl get nodes' or 'help')`, isError: true };
  }

  const args = tokens.slice(1);
  if (args.length === 0) return { output: 'kubectl controls the Kubernetes cluster manager. Type "help" for examples.' };

  const sub = args[0].toLowerCase();

  // Parse common flags
  const allNs = args.includes('-A') || args.includes('--all-namespaces');
  const wide = args.includes('-o') && args[args.indexOf('-o') + 1] === 'wide' || args.includes('-owide');
  let targetNs = state.namespace;
  const nIdx = args.indexOf('-n') !== -1 ? args.indexOf('-n') : args.indexOf('--namespace');
  if (nIdx !== -1 && args[nIdx + 1]) targetNs = args[nIdx + 1];

  const positional = [];
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === '-A' || a === '--all-namespaces' || a === '-owide') continue;
    if (a === '-o' || a === '-n' || a === '--namespace') { i++; continue; }
    if (a.startsWith('--replicas=')) continue;
    if (a === '--replicas') { i++; continue; }
    positional.push(a);
  }

  if (sub === 'cluster-info') {
    return {
      output: [
        'Kubernetes control plane is running at https://10.240.0.10:6443',
        'CoreDNS is running at https://10.240.0.10:6443/api/v1/namespaces/kube-system/services/kube-dns:dns/proxy',
        '',
        'Active namespace: ' + state.namespace
      ].join('\n')
    };
  }

  if (sub === 'version') {
    return {
      output: 'Client Version: v1.37.2\nKustomize Version: v5.6.0\nServer Version: v1.37.2'
    };
  }

  if (sub === 'get') {
    const resource = (positional[0] || '').toLowerCase();
    if (!resource) return { output: 'error: you must specify the type of resource to get (e.g., nodes, pods, deploy, rs, svc, all).', isError: true };

    if (['node', 'nodes', 'no'].includes(resource)) {
      state.flags.inspectedNodes = true;
      state.evidence['k8s-list-nodes'] = cmd;
      if (wide) {
        return {
          output: formatTable(
            ['NAME', 'STATUS', 'ROLES', 'AGE', 'VERSION', 'INTERNAL-IP', 'OS-IMAGE', 'CONTAINER-RUNTIME'],
            state.nodes.map(n => [n.name, n.status, n.roles, n.age, n.version, n.ip, n.os, n.runtime])
          )
        };
      }
      return {
        output: formatTable(
          ['NAME', 'STATUS', 'ROLES', 'AGE', 'VERSION'],
          state.nodes.map(n => [n.name, n.status, n.roles, n.age, n.version])
        )
      };
    }

    if (['pod', 'pods', 'po'].includes(resource)) {
      const list = allNs ? state.pods : state.pods.filter(p => p.namespace === targetNs);
      if (allNs || targetNs === 'kube-system') {
        state.flags.inspectedAllPods = true;
        state.evidence['k8s-inspect-pods'] = cmd;
      }
      if (list.length === 0) return { output: `No resources found in ${targetNs} namespace.` };
      const headers = allNs
        ? (wide ? ['NAMESPACE', 'NAME', 'READY', 'STATUS', 'RESTARTS', 'AGE', 'IP', 'NODE'] : ['NAMESPACE', 'NAME', 'READY', 'STATUS', 'RESTARTS', 'AGE'])
        : (wide ? ['NAME', 'READY', 'STATUS', 'RESTARTS', 'AGE', 'IP', 'NODE'] : ['NAME', 'READY', 'STATUS', 'RESTARTS', 'AGE']);
      const rows = list.map(p => {
        const base = [p.name, p.ready, p.status, String(p.restarts), p.age];
        if (wide) base.push(p.ip, p.node);
        return allNs ? [p.namespace, ...base] : base;
      });
      return { output: formatTable(headers, rows) };
    }

    if (['deploy', 'deployment', 'deployments'].includes(resource)) {
      const list = allNs ? state.deployments : state.deployments.filter(d => d.namespace === targetNs);
      const headers = allNs ? ['NAMESPACE', 'NAME', 'READY', 'UP-TO-DATE', 'AVAILABLE', 'AGE'] : ['NAME', 'READY', 'UP-TO-DATE', 'AVAILABLE', 'AGE'];
      const rows = list.map(d => {
        const running = state.pods.filter(p => p.deploy === d.name && p.status === 'Running').length;
        const base = [d.name, `${running}/${d.replicas}`, String(d.replicas), String(running), d.age];
        return allNs ? [d.namespace, ...base] : base;
      });
      return { output: formatTable(headers, rows) };
    }

    if (['rs', 'replicaset', 'replicasets'].includes(resource)) {
      const list = allNs ? state.deployments : state.deployments.filter(d => d.namespace === targetNs);
      const headers = allNs ? ['NAMESPACE', 'NAME', 'DESIRED', 'CURRENT', 'READY', 'AGE'] : ['NAME', 'DESIRED', 'CURRENT', 'READY', 'AGE'];
      const rows = list.map(d => {
        const running = state.pods.filter(p => p.deploy === d.name && p.status === 'Running').length;
        const base = [d.rsName, String(d.replicas), String(running), String(running), d.age];
        return allNs ? [d.namespace, ...base] : base;
      });
      return { output: formatTable(headers, rows) };
    }

    if (['svc', 'service', 'services'].includes(resource)) {
      const list = allNs ? state.services : state.services.filter(s => s.namespace === targetNs);
      const headers = allNs ? ['NAMESPACE', 'NAME', 'TYPE', 'CLUSTER-IP', 'EXTERNAL-IP', 'PORT(S)', 'AGE'] : ['NAME', 'TYPE', 'CLUSTER-IP', 'EXTERNAL-IP', 'PORT(S)', 'AGE'];
      const rows = list.map(s => {
        const base = [s.name, s.type, s.clusterIp, s.externalIp, s.ports, s.age];
        return allNs ? [s.namespace, ...base] : base;
      });
      return { output: formatTable(headers, rows) };
    }

    if (resource === 'all') {
      if (allNs || targetNs === 'kube-system') {
        state.flags.inspectedAllPods = true;
        state.evidence['k8s-inspect-pods'] = cmd;
      }
      const podsOut = execute(state, `kubectl get pods ${allNs ? '-A' : '-n ' + targetNs}`).output;
      const svcOut = execute(state, `kubectl get svc ${allNs ? '-A' : '-n ' + targetNs}`).output;
      const depOut = execute(state, `kubectl get deploy ${allNs ? '-A' : '-n ' + targetNs}`).output;
      const rsOut = execute(state, `kubectl get rs ${allNs ? '-A' : '-n ' + targetNs}`).output;
      return { output: `--- PODS ---\n${podsOut}\n\n--- SERVICES ---\n${svcOut}\n\n--- DEPLOYMENTS ---\n${depOut}\n\n--- REPLICASETS ---\n${rsOut}` };
    }

    return { output: `error: the server doesn't have a resource type "${resource}"`, isError: true };
  }

  if (sub === 'describe') {
    const resource = (positional[0] || '').toLowerCase();
    const name = positional[1];
    if (!resource || !name) return { output: 'usage: kubectl describe <node|pod|deploy> <name>', isError: true };

    if (['node', 'nodes'].includes(resource)) {
      const node = state.nodes.find(n => n.name === name);
      if (!node) return { output: `Error from server (NotFound): nodes "${name}" not found`, isError: true };
      if (node.roles === 'worker') {
        state.flags.describedWorker = true;
        state.evidence['k8s-describe-node'] = cmd;
      }
      const hosted = state.pods.filter(p => p.node === node.name);
      return {
        output: [
          `Name:               ${node.name}`,
          `Roles:              ${node.roles}`,
          `Labels:             kubernetes.io/arch=amd64, kubernetes.io/os=linux, node-role.kubernetes.io/${node.roles}=`,
          `Taints:             ${node.roles === 'control-plane' ? 'node-role.kubernetes.io/control-plane:NoSchedule' : '<none>'}`,
          `Addresses:          InternalIP: ${node.ip}`,
          `Capacity:           cpu: ${node.cpu}, memory: ${node.mem}, pods: 110`,
          `System Info:        OS: ${node.os} | Kernel: ${node.kernel} | Runtime: ${node.runtime}`,
          `Conditions:         Ready=True (KubeletReady: kubelet is posting ready status)`,
          `Non-terminated Pods: (${hosted.length} in total)`,
          ...hosted.map(p => `  ${p.namespace}/${p.name} (${p.status})`)
        ].join('\n')
      };
    }

    if (['pod', 'pods'].includes(resource)) {
      const pod = state.pods.find(p => p.name === name);
      if (!pod) return { output: `Error from server (NotFound): pods "${name}" not found`, isError: true };
      return {
        output: [
          `Name:             ${pod.name}`,
          `Namespace:        ${pod.namespace}`,
          `Node:             ${pod.node}`,
          `Status:           ${pod.status}`,
          `IP:               ${pod.ip}`,
          `Controlled By:    ${pod.deploy ? 'ReplicaSet/' + state.deployments.find(d => d.name === pod.deploy)?.rsName : 'Node/' + pod.node}`,
          `Containers:`,
          `  app:`,
          `    Image:        ${pod.image}`,
          `    Ready:        True`,
          `    Restart Count: ${pod.restarts}`,
          `Events:`,
          `  Normal  Scheduled  Successfully assigned ${pod.namespace}/${pod.name} to ${pod.node}`,
          `  Normal  Pulled     Container image "${pod.image}" already present on machine`,
          `  Normal  Started    Started container app`
        ].join('\n')
      };
    }

    if (['deploy', 'deployment', 'deployments'].includes(resource)) {
      const dep = state.deployments.find(d => d.name === name);
      if (!dep) return { output: `Error from server (NotFound): deployments.apps "${name}" not found`, isError: true };
      const running = state.pods.filter(p => p.deploy === dep.name).length;
      return {
        output: [
          `Name:                   ${dep.name}`,
          `Namespace:              ${dep.namespace}`,
          `Replicas:               ${dep.replicas} desired | ${running} updated | ${running} total | ${running} available`,
          `StrategyType:           RollingUpdate`,
          `Pod Template:`,
          `  Image:                ${dep.image}`,
          `NewReplicaSet:          ${dep.rsName} (${running}/${dep.replicas} replicas created)`,
          `Events:`,
          ...state.events.filter(e => e.object.includes(dep.name) || e.object.includes(dep.rsName)).slice(-4).map(e => `  ${e.type}  ${e.reason}  ${e.message}`)
        ].join('\n')
      };
    }

    return { output: `error: describe supports node, pod, or deploy (got "${resource}")`, isError: true };
  }

  if (sub === 'scale') {
    let targetType = '';
    let targetName = '';
    if (positional[0] && positional[0].includes('/')) {
      [targetType, targetName] = positional[0].split('/');
    } else {
      targetType = positional[0] || '';
      targetName = positional[1] || '';
    }
    let replicasStr = null;
    for (let i = 0; i < args.length; i++) {
      if (args[i].startsWith('--replicas=')) replicasStr = args[i].split('=')[1];
      if (args[i] === '--replicas' && args[i + 1]) replicasStr = args[i + 1];
    }
    const replicas = Number(replicasStr);
    if (!['deploy', 'deployment', 'deployments'].includes(targetType.toLowerCase()) || !targetName || Number.isNaN(replicas) || replicas < 0 || replicas > 10) {
      return { output: 'usage: kubectl scale deploy <name> --replicas=<0..10>', isError: true };
    }
    const dep = state.deployments.find(d => d.name === targetName);
    if (!dep) return { output: `Error from server (NotFound): deployments.apps "${targetName}" not found`, isError: true };

    dep.replicas = replicas;
    const { created, removed } = reconcileDeploy(state, dep);
    if (dep.name === 'web-gateway' && replicas === 3) {
      state.flags.scaledWebGateway = true;
      state.evidence['k8s-scale-deploy'] = cmd;
    }
    const notes = [];
    if (created.length) notes.push(`[Reconciler] Created ${created.length} pod(s): ${created.map(p => `${p.name} on ${p.node}`).join(', ')}`);
    if (removed.length) notes.push(`[Reconciler] Terminated ${removed.length} pod(s): ${removed.map(p => p.name).join(', ')}`);
    return { output: [`deployment.apps/${dep.name} scaled`, ...notes].join('\n') };
  }

  if (sub === 'delete') {
    let resource = (positional[0] || '').toLowerCase();
    let name = positional[1];
    if (resource.includes('/')) {
      [resource, name] = resource.split('/');
    }
    if (!['pod', 'pods', 'po'].includes(resource) || !name) {
      return { output: 'usage: kubectl delete pod <pod-name>', isError: true };
    }
    const idx = state.pods.findIndex(p => p.name === name);
    if (idx === -1) return { output: `Error from server (NotFound): pods "${name}" not found`, isError: true };

    const pod = state.pods[idx];
    if (pod.namespace === 'kube-system') {
      return { output: `Static pod "${pod.name}" in kube-system cannot be removed from this lab context.`, isError: true };
    }
    state.pods.splice(idx, 1);
    const lines = [`pod "${pod.name}" deleted`];
    if (pod.deploy) {
      const dep = state.deployments.find(d => d.name === pod.deploy);
      if (dep) {
        const { created } = reconcileDeploy(state, dep);
        if (created.length > 0) {
          lines.push(`[ReplicaSet Controller] Desired replicas=${dep.replicas}, actual=${dep.replicas - created.length} -> creating replacement pod ${created[0].name} on ${created[0].node} (Running)`);
          if (dep.name === 'web-gateway') {
            state.flags.triggeredSelfHeal = true;
            state.evidence['k8s-self-heal'] = cmd;
          }
        }
      }
    }
    return { output: lines.join('\n') };
  }

  if (sub === 'logs') {
    const name = positional[0];
    if (!name) return { output: 'usage: kubectl logs <pod-name>', isError: true };
    const pod = state.pods.find(p => p.name === name);
    if (!pod) return { output: `Error from server (NotFound): pods "${name}" not found`, isError: true };
    return {
      output: [
        `2026-12-25T16:10:02Z INFO  [${pod.name}] Starting service on ${pod.ip}:8080`,
        `2026-12-25T16:10:03Z INFO  [${pod.name}] Loaded mTLS trust bundle from /var/run/secrets/kubernetes.io/serviceaccount/ca.crt`,
        `2026-12-25T16:10:04Z INFO  [${pod.name}] Readiness probe /healthz -> 200 OK`,
        `2026-12-25T16:14:19Z INFO  [${pod.name}] Request GET /api/status 200 1.4ms`
      ].join('\n')
    };
  }

  return { output: `error: unknown kubectl subcommand "${sub}". Type 'help' to see supported commands.`, isError: true };
}

function evaluateCheckpoints(state) {
  return {
    'k8s-list-nodes': { passed: Boolean(state.flags.inspectedNodes), evidence: state.evidence['k8s-list-nodes'] || null },
    'k8s-describe-node': { passed: Boolean(state.flags.describedWorker), evidence: state.evidence['k8s-describe-node'] || null },
    'k8s-inspect-pods': { passed: Boolean(state.flags.inspectedAllPods), evidence: state.evidence['k8s-inspect-pods'] || null },
    'k8s-scale-deploy': { passed: Boolean(state.flags.scaledWebGateway), evidence: state.evidence['k8s-scale-deploy'] || null },
    'k8s-self-heal': { passed: Boolean(state.flags.triggeredSelfHeal), evidence: state.evidence['k8s-self-heal'] || null }
  };
}

module.exports = { createInitialState, execute, evaluateCheckpoints };
