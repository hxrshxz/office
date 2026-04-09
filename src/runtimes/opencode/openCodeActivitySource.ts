import {
  OPENCODE_ACTIVITY_ATTACH_MAX_ATTEMPTS,
  OPENCODE_ACTIVITY_ATTACH_POST_COMPLETE_MAX_ATTEMPTS,
  OPENCODE_ACTIVITY_ATTACH_RETRY_DELAY_MS,
} from '../../constants.js';
import type { AgentStatusValue, OfficeEvent } from '../../types.js';
import type {
  OpenCodeActivitySubscription,
  OpenCodeActivityTransport,
} from './openCodeActivityTransport.js';

export type OpenCodeOfficeEvent = OfficeEvent;

type ToolEventMetadata = { toolId: string; toolName?: string; taskLabel?: string };

type OpenCodeActivitySourceOptions = {
  agentId: number;
  sessionId: string;
  serverUrl: string;
  projectDir: string;
  transport: OpenCodeActivityTransport;
  onEvent: (event: OpenCodeOfficeEvent) => void;
  onTerminalFailure?: () => void;
};

type OpenCodeToolPart = {
  type?: unknown;
  callID?: unknown;
  callId?: unknown;
  tool?: unknown;
  state?: unknown;
  label?: unknown;
  metadata?: unknown;
};

type OpenCodeToolState = {
  status?: unknown;
  input?: unknown;
  metadata?: unknown;
};

type OpenCodeMessagePartUpdatedEvent = {
  properties?: {
    sessionID?: unknown;
    sessionId?: unknown;
    part?: OpenCodeToolPart;
  };
};

type OpenCodeSessionWaitingEvent = {
  properties?: {
    sessionID?: unknown;
    sessionId?: unknown;
    reason?: unknown;
  };
};

type OpenCodeSessionActiveEvent = {
  properties?: {
    sessionID?: unknown;
    sessionId?: unknown;
  };
};

type OpenCodeSessionStatusEvent = {
  properties?: {
    sessionID?: unknown;
    sessionId?: unknown;
    status?: {
      type?: unknown;
      attempt?: unknown;
      message?: unknown;
      next?: unknown;
    };
  };
};

type OpenCodeSessionLifecycleEvent = {
  properties?: {
    sessionID?: unknown;
    sessionId?: unknown;
    info?: {
      id?: unknown;
      parentID?: unknown;
      parentId?: unknown;
      title?: unknown;
    };
    error?: {
      data?: {
        message?: unknown;
      };
    };
  };
};

const OPENCODE_TOOL_RUNNING_STATES = new Set(['pending', 'running']);
const OPENCODE_TOOL_DONE_STATES = new Set(['completed', 'error']);

function buildAgentStatusEvent(id: number, status: AgentStatusValue, detail?: string): OfficeEvent {
  return {
    type: 'agentStatus',
    id,
    status,
    ...(detail ? { detail } : {}),
  };
}

function buildAgentIdleEvent(id: number): OfficeEvent {
  return { type: 'agentIdle', id };
}

function buildAgentToolsClearEvent(id: number): OfficeEvent {
  return { type: 'agentToolsClear', id };
}

function buildAgentToolPermissionEvent(id: number): OfficeEvent {
  return { type: 'agentToolPermission', id };
}

function buildAgentToolPermissionClearEvent(id: number): OfficeEvent {
  return { type: 'agentToolPermissionClear', id };
}

function buildAgentToolStartEvent(
  id: number,
  metadata: ToolEventMetadata,
  status: string,
): OfficeEvent {
  return {
    type: 'agentToolStart',
    id,
    toolId: metadata.toolId,
    status,
    ...(metadata.toolName ? { toolName: metadata.toolName } : {}),
    ...(metadata.taskLabel ? { taskLabel: metadata.taskLabel } : {}),
  };
}

function buildAgentToolDoneEvent(id: number, metadata: ToolEventMetadata): OfficeEvent {
  return {
    type: 'agentToolDone',
    id,
    toolId: metadata.toolId,
    ...(metadata.toolName ? { toolName: metadata.toolName } : {}),
    ...(metadata.taskLabel ? { taskLabel: metadata.taskLabel } : {}),
  };
}

function buildSubagentToolStartEvent(
  id: number,
  parentToolId: string,
  metadata: ToolEventMetadata,
  status: string,
): OfficeEvent {
  return {
    type: 'subagentToolStart',
    id,
    parentToolId,
    toolId: metadata.toolId,
    status,
    ...(metadata.toolName ? { toolName: metadata.toolName } : {}),
    ...(metadata.taskLabel ? { taskLabel: metadata.taskLabel } : {}),
  };
}

function buildSubagentToolDoneEvent(
  id: number,
  parentToolId: string,
  metadata: ToolEventMetadata,
): OfficeEvent {
  return {
    type: 'subagentToolDone',
    id,
    parentToolId,
    toolId: metadata.toolId,
    ...(metadata.toolName ? { toolName: metadata.toolName } : {}),
    ...(metadata.taskLabel ? { taskLabel: metadata.taskLabel } : {}),
  };
}

function buildSubagentClearEvent(
  id: number,
  parentToolId: string,
  taskLabel?: string,
): OfficeEvent {
  return {
    type: 'subagentClear',
    id,
    parentToolId,
    ...(taskLabel ? { taskLabel } : {}),
  };
}

function buildSubagentToolPermissionEvent(id: number, parentToolId: string): OfficeEvent {
  return {
    type: 'subagentToolPermission',
    id,
    parentToolId,
  };
}

function getEventSessionId(
  properties: { sessionID?: unknown; sessionId?: unknown } | undefined,
): string | undefined {
  return typeof properties?.sessionID === 'string' && properties.sessionID.length > 0
    ? properties.sessionID
    : typeof properties?.sessionId === 'string' && properties.sessionId.length > 0
      ? properties.sessionId
      : undefined;
}

function buildToolEventMetadata(
  part: OpenCodeToolPart,
): { toolId: string; toolName?: string; taskLabel?: string } | null {
  const callId =
    typeof part.callID === 'string' && part.callID.length > 0
      ? part.callID
      : typeof part.callId === 'string' && part.callId.length > 0
        ? part.callId
        : undefined;
  const toolName = typeof part.tool === 'string' && part.tool.length > 0 ? part.tool : undefined;
  if (!callId) {
    return null;
  }
  const toolState = part.state as OpenCodeToolState | undefined;
  const stateInput =
    toolState?.input && typeof toolState.input === 'object'
      ? (toolState.input as Record<string, unknown>)
      : undefined;
  const taskDescription =
    typeof stateInput?.description === 'string' && stateInput.description.length > 0
      ? stateInput.description
      : undefined;
  const taskLabel =
    typeof part.label === 'string' && part.label.length > 0 ? part.label : taskDescription;
  return {
    toolId: callId,
    toolName,
    taskLabel,
  };
}

function extractChildSessionId(part: OpenCodeToolPart): string | undefined {
  const toolState = part.state as OpenCodeToolState | undefined;
  const metadata =
    toolState?.metadata && typeof toolState.metadata === 'object'
      ? (toolState.metadata as Record<string, unknown>)
      : part.metadata && typeof part.metadata === 'object'
        ? (part.metadata as Record<string, unknown>)
        : undefined;
  const sessionId =
    typeof metadata?.sessionId === 'string' && metadata.sessionId.length > 0
      ? metadata.sessionId
      : typeof metadata?.sessionID === 'string' && metadata.sessionID.length > 0
        ? metadata.sessionID
        : undefined;
  return sessionId;
}

export class OpenCodeActivitySource {
  private subscription: OpenCodeActivitySubscription | null = null;
  private connectAttempt = 0;
  private disconnectAttempt = 0;
  private disconnectAttemptHadError = false;
  private attachAttempts = 0;
  private currentAttachMaxAttempts = OPENCODE_ACTIVITY_ATTACH_MAX_ATTEMPTS;
  private reconnectScheduled = false;
  private attachRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private readonly childSessionToParentTool = new Map<
    string,
    { parentToolId: string; taskLabel?: string }
  >();

  constructor(private readonly options: OpenCodeActivitySourceOptions) {}

  private registerChildSession(
    childSessionId: string,
    parentToolId: string,
    taskLabel?: string,
  ): void {
    this.childSessionToParentTool.set(childSessionId, { parentToolId, taskLabel });
  }

  private getMappedChildSession(
    sessionId: string,
  ): { parentToolId: string; taskLabel?: string } | undefined {
    return this.childSessionToParentTool.get(sessionId);
  }

  private clearMappedChildSession(sessionId: string): OpenCodeOfficeEvent[] {
    const childSession = this.childSessionToParentTool.get(sessionId);
    if (!childSession) {
      return [];
    }
    this.childSessionToParentTool.delete(sessionId);
    return [
      buildSubagentClearEvent(
        this.options.agentId,
        childSession.parentToolId,
        childSession.taskLabel,
      ),
    ];
  }

  private normalizeEvent(event: unknown): OpenCodeOfficeEvent[] {
    if (!event || typeof event !== 'object') {
      return [];
    }

    const type = (event as { type?: unknown }).type;
    const lifecycleEvent = event as OpenCodeSessionLifecycleEvent;
    const sessionId = getEventSessionId(lifecycleEvent.properties);
    const detail = (event as { detail?: unknown }).detail;
    const detailFromProperties = lifecycleEvent.properties?.error?.data?.message;
    const normalizedDetail =
      typeof detail === 'string' && detail.length > 0
        ? detail
        : typeof detailFromProperties === 'string' && detailFromProperties.length > 0
          ? detailFromProperties
          : undefined;

    if (type === 'message.part.updated') {
      const properties = (event as OpenCodeMessagePartUpdatedEvent).properties;
      const part = properties?.part;
      const eventSessionId = getEventSessionId(properties);
      if (!eventSessionId || !part || part.type !== 'tool') {
        return [];
      }

      const metadata = buildToolEventMetadata(part);
      if (!metadata) {
        return [];
      }

      const toolState = part.state as OpenCodeToolState | undefined;
      const state =
        typeof toolState?.status === 'string' && toolState.status.length > 0
          ? toolState.status
          : undefined;
      if (!state) {
        return [];
      }

      if (eventSessionId === this.options.sessionId) {
        const childSessionId = extractChildSessionId(part);
        if (childSessionId) {
          this.registerChildSession(childSessionId, metadata.toolId, metadata.taskLabel);
        }

        if (OPENCODE_TOOL_RUNNING_STATES.has(state)) {
          return [buildAgentToolStartEvent(this.options.agentId, metadata, state)];
        }

        if (OPENCODE_TOOL_DONE_STATES.has(state)) {
          return [buildAgentToolDoneEvent(this.options.agentId, metadata)];
        }

        return [];
      }

      const childSession = this.getMappedChildSession(eventSessionId);
      if (!childSession) {
        return [];
      }

      const subagentMetadata =
        childSession.taskLabel && !metadata.taskLabel
          ? { ...metadata, taskLabel: childSession.taskLabel }
          : metadata;
      if (OPENCODE_TOOL_RUNNING_STATES.has(state)) {
        return [
          buildSubagentToolStartEvent(
            this.options.agentId,
            childSession.parentToolId,
            subagentMetadata,
            state,
          ),
        ];
      }

      if (OPENCODE_TOOL_DONE_STATES.has(state)) {
        return [
          buildSubagentToolDoneEvent(
            this.options.agentId,
            childSession.parentToolId,
            subagentMetadata,
          ),
        ];
      }

      return [];
    }

    if (type === 'session.status') {
      const properties = (event as OpenCodeSessionStatusEvent).properties;
      const eventSessionId = getEventSessionId(properties);
      const statusType =
        typeof properties?.status?.type === 'string' ? properties.status.type : undefined;
      if (!eventSessionId || !statusType) {
        return [];
      }

      if (eventSessionId === this.options.sessionId) {
        if (statusType === 'busy') {
          return [{ type: 'agentStatus', id: this.options.agentId, status: 'active' as const }];
        }
        if (statusType === 'idle') {
          return [{ type: 'agentIdle' as const, id: this.options.agentId }];
        }
        if (statusType === 'retry') {
          return [{ type: 'agentStatus', id: this.options.agentId, status: 'waiting' as const }];
        }
        return [];
      }

      if (this.getMappedChildSession(eventSessionId)) {
        if (statusType === 'idle') {
          return this.clearMappedChildSession(eventSessionId);
        }
      }
      return [];
    }

    if (type === 'session.created' || type === 'session.updated') {
      const childInfo = lifecycleEvent.properties?.info;
      const childSessionId =
        typeof childInfo?.id === 'string' && childInfo.id.length > 0 ? childInfo.id : sessionId;
      const parentSessionId =
        typeof childInfo?.parentID === 'string' && childInfo.parentID.length > 0
          ? childInfo.parentID
          : typeof childInfo?.parentId === 'string' && childInfo.parentId.length > 0
            ? childInfo.parentId
            : undefined;
      if (!childSessionId || !parentSessionId || parentSessionId !== this.options.sessionId) {
        return [];
      }

      const childSession = this.getMappedChildSession(childSessionId);
      if (!childSession) {
        return [];
      }

      if (
        !childSession.taskLabel &&
        typeof childInfo?.title === 'string' &&
        childInfo.title.length > 0
      ) {
        this.registerChildSession(childSessionId, childSession.parentToolId, childInfo.title);
      }
      return [];
    }

    if (type === 'session.active') {
      const properties = (event as OpenCodeSessionActiveEvent).properties;
      if (getEventSessionId(properties)) {
        if (
          sessionId &&
          sessionId !== this.options.sessionId &&
          this.getMappedChildSession(sessionId)
        ) {
          return [{ type: 'agentToolPermissionClear', id: this.options.agentId }];
        }
        return [
          { type: 'agentToolPermissionClear', id: this.options.agentId },
          { type: 'agentStatus', id: this.options.agentId, status: 'active' },
        ];
      }
      return [{ type: 'agentStatus', id: this.options.agentId, status: 'active' }];
    }
    if (type === 'session.idle') {
      if (sessionId && sessionId !== this.options.sessionId) {
        return this.clearMappedChildSession(sessionId);
      }
      return [{ type: 'agentIdle', id: this.options.agentId }];
    }
    if (type === 'session.error') {
      if (sessionId && sessionId !== this.options.sessionId) {
        return this.clearMappedChildSession(sessionId);
      }
      return [
        {
          type: 'agentStatus',
          id: this.options.agentId,
          status: 'error',
          detail: normalizedDetail,
        },
      ];
    }
    if (type === 'session.waiting') {
      const properties = (event as OpenCodeSessionWaitingEvent).properties;
      if (
        sessionId &&
        sessionId !== this.options.sessionId &&
        this.getMappedChildSession(sessionId)
      ) {
        if (properties?.reason === 'permission') {
          const childSession = this.getMappedChildSession(sessionId);
          if (!childSession) {
            return [];
          }
          return [
            { type: 'agentToolPermission', id: this.options.agentId },
            buildSubagentToolPermissionEvent(this.options.agentId, childSession.parentToolId),
          ];
        }
        return [];
      }
      if (properties?.reason === 'permission') {
        return [{ type: 'agentToolPermission', id: this.options.agentId }];
      }
      return [{ type: 'agentStatus', id: this.options.agentId, status: 'waiting' }];
    }

    return [];
  }

  private scheduleReconnect(error?: Error, delayMs = 0): void {
    if (this.disposed || this.reconnectScheduled) {
      return;
    }

    this.reconnectScheduled = true;
    if (delayMs <= 0) {
      queueMicrotask(() => {
        void this.reconnect(error);
      });
      return;
    }

    this.attachRetryTimer = setTimeout(() => {
      this.attachRetryTimer = null;
      void this.reconnect(error);
    }, delayMs);
  }

  async connect(scheduleRetryOnFailure = true): Promise<boolean> {
    if (this.disposed) {
      return false;
    }
    if (this.subscription) {
      return true;
    }

    const attempt = ++this.connectAttempt;

    const subscription = await this.options.transport.subscribe(
      this.options.serverUrl,
      this.options.sessionId,
      this.options.projectDir,
      (event) => {
        const normalized = this.normalizeEvent(event);
        for (const normalizedEvent of normalized) {
          this.options.onEvent(normalizedEvent);
        }
      },
      (error) => {
        this.handleDisconnect(attempt, error, false);
      },
      () => {
        this.handleDisconnect(attempt, undefined, true);
      },
    );

    if (!subscription) {
      this.attachAttempts += 1;
      if (scheduleRetryOnFailure) {
        this.scheduleReconnect(
          new Error('OpenCode activity stream disconnected'),
          OPENCODE_ACTIVITY_ATTACH_RETRY_DELAY_MS,
        );
      }
      return false;
    }

    this.subscription = subscription;
    this.disconnectAttempt = 0;
    this.disconnectAttemptHadError = false;
    this.attachAttempts = 0;
    this.currentAttachMaxAttempts = OPENCODE_ACTIVITY_ATTACH_MAX_ATTEMPTS;
    this.reconnectScheduled = false;
    return true;
  }

  private handleDisconnect(attempt: number, error?: Error, completedCleanly = false): void {
    if (this.disposed || attempt !== this.connectAttempt) {
      return;
    }

    if (this.disconnectAttempt === attempt) {
      if (this.disconnectAttemptHadError || completedCleanly) {
        return;
      }
      this.disconnectAttemptHadError = true;
    } else {
      this.disconnectAttempt = attempt;
      this.disconnectAttemptHadError = !completedCleanly;
    }

    this.subscription = null;
    this.currentAttachMaxAttempts = completedCleanly
      ? OPENCODE_ACTIVITY_ATTACH_POST_COMPLETE_MAX_ATTEMPTS
      : OPENCODE_ACTIVITY_ATTACH_MAX_ATTEMPTS;
    this.scheduleReconnect(error);
  }

  private async reconnect(error?: Error): Promise<void> {
    if (this.disposed) {
      this.reconnectScheduled = false;
      return;
    }

    const connected = await this.connect(false);
    if (connected) {
      return;
    }

    if (this.attachAttempts < this.currentAttachMaxAttempts) {
      this.reconnectScheduled = false;
      this.scheduleReconnect(error, OPENCODE_ACTIVITY_ATTACH_RETRY_DELAY_MS);
      return;
    }

    this.reconnectScheduled = false;
    this.attachAttempts = 0;
    this.currentAttachMaxAttempts = OPENCODE_ACTIVITY_ATTACH_MAX_ATTEMPTS;
    this.options.onTerminalFailure?.();
    const detail = error?.message?.trim();
    this.options.onEvent({ type: 'agentToolsClear', id: this.options.agentId });
    this.options.onEvent({
      type: 'agentStatus',
      id: this.options.agentId,
      status: 'error',
      detail: detail && detail.length > 0 ? detail : 'OpenCode activity stream disconnected',
    });
  }

  dispose(): void {
    this.disposed = true;
    this.reconnectScheduled = false;
    if (this.attachRetryTimer) {
      clearTimeout(this.attachRetryTimer);
      this.attachRetryTimer = null;
    }
    this.childSessionToParentTool.clear();
    this.subscription?.dispose();
    this.subscription = null;
  }
}
