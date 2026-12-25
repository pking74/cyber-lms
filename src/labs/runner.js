const k8sEngine = require('./k8s-engine');
const bashEngine = require('./bash-engine');
const pwshEngine = require('./pwsh-engine');

const ENGINES = {
  k8s: k8sEngine,
  bash: bashEngine,
  pwsh: pwshEngine
};

/**
 * Pluggable LabRunner Interface
 * Both v1 SimulatedLabRunner and v2 RemoteSandboxRunner conform to:
 *  - initSession(runnerType) -> initialState
 *  - execute(runnerType, state, command) -> { output, clear?, isError?, state }
 *  - evaluateCheckpoints(runnerType, state) -> { [checkpointId]: { passed, evidence } }
 *  - reset(runnerType) -> initialState
 */
class SimulatedLabRunner {
  initSession(runnerType) {
    const engine = ENGINES[runnerType];
    if (!engine) throw new Error(`Unsupported lab runner type: ${runnerType}`);
    return engine.createInitialState();
  }

  execute(runnerType, state, command) {
    const engine = ENGINES[runnerType];
    if (!engine) throw new Error(`Unsupported lab runner type: ${runnerType}`);
    const currentState = state || engine.createInitialState();
    const result = engine.execute(currentState, command);
    return {
      output: result.output || '',
      clear: Boolean(result.clear),
      isError: Boolean(result.isError),
      state: currentState
    };
  }

  evaluateCheckpoints(runnerType, state) {
    const engine = ENGINES[runnerType];
    if (!engine) throw new Error(`Unsupported lab runner type: ${runnerType}`);
    return engine.evaluateCheckpoints(state || engine.createInitialState());
  }

  reset(runnerType) {
    return this.initSession(runnerType);
  }
}

/**
 * v2 Stub: RemoteSandboxRunner
 * Ready to connect an external Kubernetes cluster, ephemeral container VM, or Killercoda/Firecracker sandbox API
 * when LAB_RUNNER_MODE=remote and SANDBOX_API_URL are configured.
 */
class RemoteSandboxRunner {
  constructor(options = {}) {
    this.apiUrl = options.apiUrl || process.env.SANDBOX_API_URL || '';
    this.apiKey = options.apiKey || process.env.SANDBOX_API_KEY || '';
  }

  async initSession(runnerType, context = {}) {
    throw new Error(`RemoteSandboxRunner not yet enabled for "${runnerType}". Configure SANDBOX_API_URL in v2 to provision isolated external sandboxes.`);
  }

  async execute(runnerType, state, command) {
    throw new Error('RemoteSandboxRunner.execute() requires v2 external sandbox orchestrator.');
  }

  async evaluateCheckpoints(runnerType, state) {
    throw new Error('RemoteSandboxRunner.evaluateCheckpoints() requires v2 external sandbox orchestrator.');
  }

  async reset(runnerType, state) {
    throw new Error('RemoteSandboxRunner.reset() requires v2 external sandbox orchestrator.');
  }
}

function getLabRunner() {
  if (process.env.LAB_RUNNER_MODE === 'remote' && process.env.SANDBOX_API_URL) {
    return new RemoteSandboxRunner();
  }
  return new SimulatedLabRunner();
}

module.exports = {
  SimulatedLabRunner,
  RemoteSandboxRunner,
  getLabRunner
};
