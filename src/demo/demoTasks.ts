// ── Demo Data: Tasks, Names, Tool Sequences ───────────────

export const DEMO_TASKS = [
  'Refactoring auth module',
  'Writing unit tests for UserService',
  'Code review: PR #287',
  'Fixing bug #342 — null pointer in parser',
  'Implementing rate limiter middleware',
  'Migrating database schema v3',
  'Adding WebSocket support',
  'Optimizing query performance',
  'Setting up CI/CD pipeline',
  'Writing API documentation',
  'Implementing caching layer',
  'Fixing flaky test suite',
  'Adding input validation',
  'Refactoring error handling',
  'Building search index',
  'Updating dependency versions',
] as const;

export const DEMO_TOOLS = [
  'Read',
  'Edit',
  'Write',
  'Bash',
  'Grep',
  'Glob',
  'Fetch',
  'ListDir',
] as const;

export const DEMO_AGENT_NAMES = [
  'Agent Alpha',
  'Agent Beta',
  'Agent Gamma',
  'Agent Delta',
  'Agent Epsilon',
  'Agent Zeta',
] as const;

export const DEMO_SUBAGENT_NAMES = [
  'Sub-task Runner',
  'Test Executor',
  'Lint Checker',
  'Type Checker',
  'Build Worker',
] as const;

export const DEMO_LOG_DESCRIPTIONS: Record<string, string[]> = {
  tool_call: [
    'Reading src/auth/middleware.ts',
    'Editing src/services/user.ts:42',
    'Running npm test',
    'Searching for "handleError" in src/',
    'Writing src/utils/validators.ts',
    'Listing files in src/components/',
    'Fetching API schema from endpoint',
    'Running eslint --fix',
    'Grepping for deprecated imports',
    'Reading package.json',
  ],
  message: [
    'Analyzing code structure...',
    'Found 3 issues to address',
    'Implementing fix for edge case',
    'Refactoring to use new pattern',
    'Tests passing, moving to next step',
    'Identified root cause of the bug',
    'Applying suggested changes',
    'Reviewing changes before commit',
  ],
  state_change: [
    'Started working on task',
    'Pausing to review context',
    'Spawning sub-agent for testing',
    'Resuming after sub-task completed',
    'Task completed successfully',
    'Encountered an issue, investigating',
  ],
};

/** Pick a random element from an array */
export function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Generate a unique ID */
export function demoId(): string {
  return `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Random integer in [min, max] inclusive */
export function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
