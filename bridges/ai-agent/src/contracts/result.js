export const RESULT_VERSION = '1.0';
export const RESULT_STATUSES = ['succeeded', 'failed', 'timeout', 'cancelled', 'unknown'];
export const EVENT_TYPES = [
  'task.created',
  'task.authorized',
  'task.rejected',
  'task.started',
  'task.completed',
  'task.failed',
  'task.timeout',
  'task.unknown',
  'task.cancelled',
  'task.reconciled',
];

export function createResult({
  taskId,
  executor,
  status,
  output = '',
  error = null,
  exitCode = null,
  sessionId = null,
  startedAt = null,
  finishedAt = null,
}) {
  return {
    result_version: RESULT_VERSION,
    task_id: taskId,
    executor,
    status,
    output: typeof output === 'string' ? output : String(output ?? ''),
    error: error ? String(error) : null,
    exit_code: exitCode === undefined ? null : exitCode,
    session_id: sessionId || null,
    started_at: startedAt,
    finished_at: finishedAt,
  };
}

export function validateResult(result) {
  const errors = [];
  if (!result || typeof result !== 'object') return { ok: false, errors: ['result must be an object'] };
  if (result.result_version !== RESULT_VERSION) errors.push(`result_version must be "${RESULT_VERSION}"`);
  if (typeof result.task_id !== 'string' || !result.task_id.trim()) errors.push('task_id is required');
  if (!RESULT_STATUSES.includes(result.status)) errors.push(`status must be one of: ${RESULT_STATUSES.join(', ')}`);
  return { ok: errors.length === 0, errors };
}

export function createEvent({ taskId, type, payload = {}, at = null }) {
  return {
    contract_version: RESULT_VERSION,
    task_id: taskId,
    type,
    at: at || new Date().toISOString(),
    payload: payload && typeof payload === 'object' ? payload : {},
  };
}

export function validateEvent(event) {
  const errors = [];
  if (!event || typeof event !== 'object') return { ok: false, errors: ['event must be an object'] };
  if (!EVENT_TYPES.includes(event.type)) errors.push(`type must be one of: ${EVENT_TYPES.join(', ')}`);
  if (typeof event.task_id !== 'string' || !event.task_id.trim()) errors.push('task_id is required');
  if (!event.at || Number.isNaN(Date.parse(event.at))) errors.push('at must be an ISO-8601 date-time');
  return { ok: errors.length === 0, errors };
}
