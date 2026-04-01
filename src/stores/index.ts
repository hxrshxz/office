import { create } from 'zustand';
import type {
  Agent,
  OfficeLayout,
  CameraState,
  ActivityLogEntry,
  ChatMessage,
  Notification,
  AppConfig,
} from '../types';

// ── Agent Store ────────────────────────────────────────────

interface AgentStore {
  agents: Record<string, Agent>;
  selectedAgentId: string | null;

  addAgent: (agent: Agent) => void;
  updateAgent: (id: string, updates: Partial<Agent>) => void;
  removeAgent: (id: string) => void;
  selectAgent: (id: string | null) => void;
  getAgent: (id: string) => Agent | undefined;
  getChildAgents: (parentId: string) => Agent[];
}

export const useAgentStore = create<AgentStore>((set, get) => ({
  agents: {},
  selectedAgentId: null,

  addAgent: (agent) =>
    set((s) => ({ agents: { ...s.agents, [agent.id]: agent } })),

  updateAgent: (id, updates) =>
    set((s) => ({
      agents: {
        ...s.agents,
        [id]: s.agents[id] ? { ...s.agents[id], ...updates } : s.agents[id],
      },
    })),

  removeAgent: (id) =>
    set((s) => {
      const { [id]: _, ...rest } = s.agents;
      return {
        agents: rest,
        selectedAgentId: s.selectedAgentId === id ? null : s.selectedAgentId,
      };
    }),

  selectAgent: (id) => set({ selectedAgentId: id }),

  getAgent: (id) => get().agents[id],

  getChildAgents: (parentId) =>
    Object.values(get().agents).filter((a) => a.parentId === parentId),
}));

// ── Office Store ───────────────────────────────────────────

interface OfficeStore {
  layout: OfficeLayout | null;
  setLayout: (layout: OfficeLayout) => void;
}

export const useOfficeStore = create<OfficeStore>((set) => ({
  layout: null,
  setLayout: (layout) => set({ layout }),
}));

// ── Camera Store ───────────────────────────────────────────

interface CameraStore extends CameraState {
  setOffset: (x: number, y: number) => void;
  setZoom: (zoom: number) => void;
  pan: (dx: number, dy: number) => void;
}

export const useCameraStore = create<CameraStore>((set) => ({
  offsetX: 0,
  offsetY: 0,
  zoom: 1,

  setOffset: (offsetX, offsetY) => set({ offsetX, offsetY }),
  setZoom: (zoom) => set({ zoom: Math.max(0.25, Math.min(3, zoom)) }),
  pan: (dx, dy) =>
    set((s) => ({ offsetX: s.offsetX + dx, offsetY: s.offsetY + dy })),
}));

// ── Activity Log Store ─────────────────────────────────────

interface ActivityStore {
  entries: ActivityLogEntry[];
  addEntry: (entry: ActivityLogEntry) => void;
  getEntriesForAgent: (agentId: string) => ActivityLogEntry[];
  clear: () => void;
}

export const useActivityStore = create<ActivityStore>((set, get) => ({
  entries: [],

  addEntry: (entry) =>
    set((s) => ({ entries: [...s.entries, entry] })),

  getEntriesForAgent: (agentId) =>
    get().entries.filter((e) => e.agentId === agentId),

  clear: () => set({ entries: [] }),
}));

// ── Chat Store ─────────────────────────────────────────────

interface ChatStore {
  messages: ChatMessage[];
  isOpen: boolean;
  activeAgentId: string | null;

  addMessage: (message: ChatMessage) => void;
  setOpen: (open: boolean) => void;
  setActiveAgent: (agentId: string | null) => void;
  getMessagesForAgent: (agentId: string) => ChatMessage[];
}

export const useChatStore = create<ChatStore>((set, get) => ({
  messages: [],
  isOpen: false,
  activeAgentId: null,

  addMessage: (message) =>
    set((s) => ({ messages: [...s.messages, message] })),

  setOpen: (isOpen) => set({ isOpen }),

  setActiveAgent: (activeAgentId) => set({ activeAgentId }),

  getMessagesForAgent: (agentId) =>
    get().messages.filter((m) => m.agentId === agentId),
}));

// ── Notification Store ─────────────────────────────────────

interface NotificationStore {
  notifications: Notification[];
  addNotification: (notification: Notification) => void;
  markRead: (id: string) => void;
  clearAll: () => void;
  unreadCount: () => number;
}

export const useNotificationStore = create<NotificationStore>((set, get) => ({
  notifications: [],

  addNotification: (notification) =>
    set((s) => ({ notifications: [notification, ...s.notifications] })),

  markRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) =>
        n.id === id ? { ...n, read: true } : n
      ),
    })),

  clearAll: () => set({ notifications: [] }),

  unreadCount: () => get().notifications.filter((n) => !n.read).length,
}));

// ── Config Store ───────────────────────────────────────────

interface ConfigStore extends AppConfig {
  setOpenCodeUrl: (url: string) => void;
  setApiKey: (provider: string, key: string) => void;
  removeApiKey: (provider: string) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setDesktopNotifications: (enabled: boolean) => void;
  loadFromStorage: () => void;
  saveToStorage: () => void;
}

const STORAGE_KEY = 'office-config';

const defaultConfig: AppConfig = {
  openCodeUrl: 'http://localhost:19432',
  apiKeys: {},
  soundEnabled: true,
  desktopNotifications: true,
};

export const useConfigStore = create<ConfigStore>((set, get) => ({
  ...defaultConfig,

  setOpenCodeUrl: (openCodeUrl) => {
    set({ openCodeUrl });
    get().saveToStorage();
  },

  setApiKey: (provider, key) => {
    set((s) => ({ apiKeys: { ...s.apiKeys, [provider]: key } }));
    get().saveToStorage();
  },

  removeApiKey: (provider) => {
    set((s) => {
      const { [provider]: _, ...rest } = s.apiKeys;
      return { apiKeys: rest };
    });
    get().saveToStorage();
  },

  setSoundEnabled: (soundEnabled) => {
    set({ soundEnabled });
    get().saveToStorage();
  },

  setDesktopNotifications: (desktopNotifications) => {
    set({ desktopNotifications });
    get().saveToStorage();
  },

  loadFromStorage: () => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<AppConfig>;
        set({ ...defaultConfig, ...parsed });
      }
    } catch {
      // ignore parse errors
    }
  },

  saveToStorage: () => {
    const { openCodeUrl, apiKeys, soundEnabled, desktopNotifications } = get();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ openCodeUrl, apiKeys, soundEnabled, desktopNotifications })
    );
  },
}));

// ── UI Store (panels, modals) ──────────────────────────────

interface UIStore {
  inspectorOpen: boolean;
  settingsOpen: boolean;
  timelineOpen: boolean;
  demoMode: boolean;

  setInspectorOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setTimelineOpen: (open: boolean) => void;
  setDemoMode: (demo: boolean) => void;
}

export const useUIStore = create<UIStore>((set) => ({
  inspectorOpen: false,
  settingsOpen: false,
  timelineOpen: false,
  demoMode: false,

  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setTimelineOpen: (timelineOpen) => set({ timelineOpen }),
  setDemoMode: (demoMode) => set({ demoMode }),
}));
