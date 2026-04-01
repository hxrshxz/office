import { useState } from 'react';
import { useConfigStore } from '../../stores';

const PROVIDERS = [
  { id: 'openai', label: 'OpenAI', placeholder: 'sk-...' },
  { id: 'anthropic', label: 'Anthropic', placeholder: 'sk-ant-...' },
  { id: 'google', label: 'Google', placeholder: 'AIza...' },
] as const;

function maskKey(key: string): string {
  if (key.length <= 4) return key;
  return '\u2022'.repeat(12) + key.slice(-4);
}

export function ApiKeyManager() {
  const apiKeys = useConfigStore((s) => s.apiKeys);
  const setApiKey = useConfigStore((s) => s.setApiKey);
  const removeApiKey = useConfigStore((s) => s.removeApiKey);

  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  function handleSave(providerId: string) {
    if (draft.trim()) {
      setApiKey(providerId, draft.trim());
    }
    setEditing(null);
    setDraft('');
  }

  function handleEdit(providerId: string) {
    setEditing(providerId);
    setDraft('');
  }

  function handleCancel() {
    setEditing(null);
    setDraft('');
  }

  function handleRemove(providerId: string) {
    removeApiKey(providerId);
    if (editing === providerId) {
      setEditing(null);
      setDraft('');
    }
  }

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">
        API Keys
      </h3>

      <div className="space-y-3">
        {PROVIDERS.map((provider) => {
          const existingKey = apiKeys[provider.id];
          const isEditing = editing === provider.id;

          return (
            <div key={provider.id} className="space-y-1.5">
              <label className="block text-sm text-gray-400">
                {provider.label}
              </label>

              {isEditing ? (
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={provider.placeholder}
                    className="flex-1 px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100 text-sm placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSave(provider.id);
                      if (e.key === 'Escape') handleCancel();
                    }}
                  />
                  <button
                    onClick={() => handleSave(provider.id)}
                    className="px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm rounded-lg transition-colors"
                  >
                    Save
                  </button>
                  <button
                    onClick={handleCancel}
                    className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : existingKey ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 px-3 py-2 bg-gray-700/50 border border-gray-600/50 rounded-lg text-gray-400 text-sm font-mono">
                    {maskKey(existingKey)}
                  </div>
                  <button
                    onClick={() => handleEdit(provider.id)}
                    className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm rounded-lg transition-colors"
                  >
                    Update
                  </button>
                  <button
                    onClick={() => handleRemove(provider.id)}
                    className="px-3 py-2 bg-red-900/50 hover:bg-red-800/50 text-red-400 text-sm rounded-lg transition-colors"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => handleEdit(provider.id)}
                  className="w-full px-3 py-2 bg-gray-700/50 border border-dashed border-gray-600 rounded-lg text-gray-500 text-sm hover:border-gray-500 hover:text-gray-400 transition-colors text-left"
                >
                  + Add {provider.label} key
                </button>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-amber-400/80 flex items-start gap-1.5 mt-3">
        <span className="shrink-0 mt-0.5">&#x1f512;</span>
        Keys are stored locally in your browser and never sent to any server.
      </p>
    </div>
  );
}
