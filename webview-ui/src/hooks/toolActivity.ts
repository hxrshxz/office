import type { ToolActivity } from '../office/types.js';

export function upsertToolActivity(
  list: ToolActivity[],
  toolId: string,
  status: string,
): ToolActivity[] {
  const index = list.findIndex((tool) => tool.toolId === toolId);
  if (index === -1) {
    return [...list, { toolId, status, done: false }];
  }
  const existing = list[index];
  if (existing.status === status) {
    return list;
  }
  const next = [...list];
  next[index] = { ...existing, status };
  return next;
}
