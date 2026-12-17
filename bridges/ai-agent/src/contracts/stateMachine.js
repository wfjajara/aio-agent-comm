export const TASK_STATES = [
  'CREATED',
  'AUTHORIZED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'TIMEOUT',
  'UNKNOWN',
  'CANCELLED',
  'REJECTED',
];

export const TRANSITIONS = {
  CREATED: ['AUTHORIZED', 'REJECTED', 'CANCELLED'],
  AUTHORIZED: ['RUNNING', 'CANCELLED'],
  RUNNING: ['COMPLETED', 'FAILED', 'TIMEOUT', 'UNKNOWN', 'CANCELLED'],
  COMPLETED: [],
  FAILED: [],
  TIMEOUT: [],
  UNKNOWN: [],
  CANCELLED: [],
  REJECTED: [],
};

export class TransitionError extends Error {
  constructor(from, to) {
    super(`Illegal task transition ${from} -> ${to}`);
    this.name = 'TransitionError';
    this.code = 'ILLEGAL_TRANSITION';
    this.from = from;
    this.to = to;
  }
}

export function canTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

export function assertTransition(from, to) {
  if (!canTransition(from, to)) throw new TransitionError(from, to);
}

export function transition(task, to) {
  assertTransition(task.state, to);
  task.state = to;
  return task;
}
