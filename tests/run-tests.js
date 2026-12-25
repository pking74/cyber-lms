const assert = require('assert');
const courses = require('../src/courses');
const { SimulatedLabRunner, RemoteSandboxRunner } = require('../src/labs/runner');
const { formatMoodleCsv } = require('../src/routes/instructor');

console.log('Running Cyber LMS automated unit tests...');

// 1. Modular course loader
const allCourses = courses.loadCourses(true);
assert.strictEqual(allCourses.length, 3, 'Should load 3 modular courses');
assert.strictEqual(allCourses[0].slug, 'cyb-400', 'CYB 400 should be primary course');
const cyb400Graded = courses.getGradedItems(allCourses[0]);
assert.strictEqual(cyb400Graded.length, 2, 'CYB 400 should have 2 graded items (Lab + Quiz) and exclude Optional Practice Game');
assert.ok(!cyb400Graded.some(i => i.lessonId === 'w01-optional-game'), 'Optional game must never be graded');
console.log('  ✓ Modular course loader & instructional guardrails passed');

const runner = new SimulatedLabRunner();

// 2. Kubernetes stateful simulator + self-healing
let k8s = runner.initSession('k8s');
let r = runner.execute('k8s', k8s, 'kubectl get nodes');
assert.ok(r.output.includes('control-plane-01') && r.output.includes('worker-01'), 'Should list nodes');

r = runner.execute('k8s', k8s, 'kubectl describe node worker-01');
assert.ok(r.output.includes('KubeletReady'), 'Should describe worker-01');

r = runner.execute('k8s', k8s, 'kubectl get pods -A');
assert.ok(r.output.includes('kube-apiserver-control-plane-01'), 'Should list kube-system pods');

r = runner.execute('k8s', k8s, 'kubectl scale deploy web-gateway --replicas=3');
assert.ok(r.output.includes('web-gateway scaled'), 'Should scale deployment');
const webPods = k8s.pods.filter(p => p.deploy === 'web-gateway');
assert.strictEqual(webPods.length, 3, 'Should have 3 web-gateway pods');

const podToDelete = webPods[0].name;
r = runner.execute('k8s', k8s, `kubectl delete pod ${podToDelete}`);
assert.ok(r.output.includes('ReplicaSet Controller'), 'Should trigger ReplicaSet self-healing');
const webPodsAfter = k8s.pods.filter(p => p.deploy === 'web-gateway');
assert.strictEqual(webPodsAfter.length, 3, 'ReplicaSet must restore pod count to 3');
assert.ok(!webPodsAfter.some(p => p.name === podToDelete), 'Deleted pod must be replaced by a new pod name');

const k8sEvals = runner.evaluateCheckpoints('k8s', k8s);
assert.strictEqual(Object.values(k8sEvals).filter(v => v.passed).length, 5, 'All 5 Kubernetes checkpoints should pass');
console.log('  ✓ Kubernetes stateful simulator & ReplicaSet self-healing passed');

// 3. Bash stateful simulator + pipes + chmod
let bash = runner.initSession('bash');
r = runner.execute('bash', bash, 'ls /var/log');
assert.ok(r.output.includes('auth.log'), 'Should list /var/log');
r = runner.execute('bash', bash, 'grep Failed /var/log/auth.log | wc -l');
assert.strictEqual(r.output.trim(), '4', 'Pipe grep | wc -l should count 4 failed logins');
runner.execute('bash', bash, 'mkdir incident');
runner.execute('bash', bash, 'touch incident/notes.txt');
runner.execute('bash', bash, 'chmod 600 incident/notes.txt');
const bashEvals = runner.evaluateCheckpoints('bash', bash);
assert.strictEqual(Object.values(bashEvals).filter(v => v.passed).length, 4, 'All 4 Bash checkpoints should pass');
console.log('  ✓ Bash stateful simulator & pipelines passed');

// 4. PowerShell stateful simulator + object pipeline
let pwsh = runner.initSession('pwsh');
r = runner.execute('pwsh', pwsh, 'Get-Process');
assert.ok(r.output.includes('MsMpEng'), 'Should list Windows processes');
r = runner.execute('pwsh', pwsh, 'Get-Service | Where-Object Status -eq Running | Select-Object Name, Status');
assert.ok(r.output.includes('WinDefend') && !r.output.includes('Spooler'), 'Should filter Running services');
r = runner.execute('pwsh', pwsh, 'Get-Content C:\\Logs\\security-alerts.log');
assert.ok(r.output.includes('EventID=4688'), 'Should read security alerts log');
r = runner.execute('pwsh', pwsh, 'Test-NetConnection siem.internal.local -Port 514');
assert.ok(r.output.includes('TcpTestSucceeded : True'), 'Should test SIEM port 514');
const pwshEvals = runner.evaluateCheckpoints('pwsh', pwsh);
assert.strictEqual(Object.values(pwshEvals).filter(v => v.passed).length, 4, 'All 4 PowerShell checkpoints should pass');
console.log('  ✓ PowerShell stateful simulator & object pipeline passed');

// 5. RemoteSandboxRunner v2 stub exists
const remote = new RemoteSandboxRunner();
assert.strictEqual(typeof remote.execute, 'function', 'RemoteSandboxRunner should implement runner interface');

// 6. Moodle Gradebook CSV formatter
const csv = formatMoodleCsv({
  gradedItems: [
    { lessonId: 'w01-lab-kubectl', title: '1.3 Live Lab', maxPoints: 20 },
    { lessonId: 'w01-quiz', title: '1.5 Knowledge Check', maxPoints: 10 }
  ],
  roster: [
    { email: 'maya@demo.edu', fullName: 'Maya Patel', itemScores: { 'w01-lab-kubectl': 20, 'w01-quiz': 10 }, overallPercent: 100 }
  ]
});
assert.ok(csv.startsWith('Email address,Full name,1.3 Live Lab (Max 20),1.5 Knowledge Check (Max 10),Course Total (%)'), 'CSV headers should match Moodle format');
assert.ok(csv.includes('maya@demo.edu,Maya Patel,20,10,100'), 'CSV row should include student scores');
console.log('  ✓ Moodle Gradebook CSV formatter passed');

console.log('ALL TESTS PASSED!');
