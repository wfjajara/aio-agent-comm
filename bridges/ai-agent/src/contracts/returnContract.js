// G3 — Direct return contract for canal 2 (ORCA_LOCAL).
// Maps the bridge state machine onto the minimum return states required
// by the G0 order: RECEIVED, CLAIMED, RUNNING, SUCCEEDED, FAILED, UNKNOWN,
// VERIFIED.
export const RETURN_VERSION = '1.0';
export const RETURN_STATES = [
  'RECEIVED',
  'CLAIMED',
  'RUNNING',
  'SUCCEEDED',
  'FAILED',
  'UNKNOWN',
  'VERIFIED',
];

const TASK_TO_RETURN = {
  CREATED: 'RECEIVED',
  AUTHORIZED: 'CLAIMED',
  RUNNING: 'RUNNING',
  COMPLETED: 'SUCCEEDED',
  FAILED: 'FAILED',
  TIMEOUT: 'UNKNOWN',
  UNKNOWN: 'UNKNOWN',
  CANCELLED: 'FAILED',
  REJECTED: 'FAILED',
};

export function stateToReturnState(taskState) {
  return TASK_TO_RETURN[taskState] || 'UNKNOWN';
}

export function createReturnEnvelope({ task, result = null, status = null, at = null }) {
  const terminal = status || stateToReturnState(task.state);
  if (!RETURN_STATES.includes(terminal)) {
    throw new Error(`invalid return state: ${terminal}`);
  }
  return {
    return_version: RETURN_VERSION,
    task_id: task.id,
    correlation_id: task.correlation_id || task.id,
    destination: task.destination || 'ORCA_LOCAL',
    status: terminal,
    idempotency_key: task.idempotency_key || null,
    result: result ? {
      status: result.status,
      exit_code: result.exit_code ?? null,
      session_id: result.session_id ?? null,
      started_at: result.started_at ?? null,
      finished_at: result.finished_at ?? null,
      error: result.error ?? null,
      output: result.output ?? '',
    } : null,
    at: at || new Date().toISOString(),
  };
}
