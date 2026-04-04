function quoteShellArg(value: string): string {
  return `"${value.replace(/(["\\$`])/g, '\\$1')}"`;
}

export function buildOpenCodeAttachCommand(
  serverUrl: string,
  sessionId: string,
  cwd: string,
): string {
  return `opencode attach ${serverUrl} --session ${sessionId} --dir ${quoteShellArg(cwd)}`;
}

export function extractOpenCodeSessionId(payload: unknown): string {
  if (payload && typeof payload === 'object') {
    const topLevelId = (payload as { id?: unknown }).id;
    if (typeof topLevelId === 'string' && topLevelId.length > 0) {
      return topLevelId;
    }

    const nestedId = (payload as { data?: { id?: unknown } }).data?.id;
    if (typeof nestedId === 'string' && nestedId.length > 0) {
      return nestedId;
    }
  }

  throw new Error('OpenCode session id missing from response payload');
}
