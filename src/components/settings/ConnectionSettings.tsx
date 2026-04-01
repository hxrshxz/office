import { useState, useCallback } from 'react';
import { useConfigStore } from '../../stores';

export function ConnectionSettings() {
  const openCodeUrl = useConfigStore((s) => s.openCodeUrl);
  const setOpenCodeUrl = useConfigStore((s) => s.setOpenCodeUrl);

  const [urlDraft, setUrlDraft] = useState(openCodeUrl);
  const [status, setStatus] = useState<'idle' | 'testing' | 'connected' | 'failed'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSave = useCallback(() => {
    setOpenCodeUrl(urlDraft.trim());
  }, [urlDraft, setOpenCodeUrl]);

  const testConnection = useCallback(async () => {
    const url = urlDraft.trim();
    if (!url) {
      setStatus('failed');
      setErrorMsg('URL is empty');
      return;
    }

    setStatus('testing');
    setErrorMsg('');

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        mode: 'cors',
      });
      clearTimeout(timeout);

      if (res.ok || res.status === 404) {
        // 404 is okay — server is reachable, just no route at root
        setStatus('connected');
        setOpenCodeUrl(url);
      } else {
        setStatus('failed');
        setErrorMsg(`HTTP ${res.status}`);
      }
    } catch (err) {
      setStatus('failed');
      setErrorMsg(err instanceof Error ? err.message : 'Connection failed');
    }
  }, [urlDraft, setOpenCodeUrl]);

  const statusColor =
    status === 'connected'
      ? 'text-green-400'
      : status === 'failed'
        ? 'text-red-400'
        : status === 'testing'
          ? 'text-yellow-400'
          : 'text-gray-500';

  const statusLabel =
    status === 'connected'
      ? 'Connected'
      : status === 'failed'
        ? 'Failed'
        : status === 'testing'
          ? 'Testing...'
          : 'Not tested';

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">
        Connection
      </h3>

      <div className="space-y-2">
        <label className="block text-sm text-gray-400">
          OpenCode Server URL
        </label>

        <div className="flex gap-2">
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => {
              setUrlDraft(e.target.value);
              setStatus('idle');
            }}
            placeholder="http://localhost:19432"
            className="flex-1 px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100 text-sm placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30"
            onBlur={handleSave}
            onKeyDown={(e) => {
              if (e.key === 'Enter') testConnection();
            }}
          />
          <button
            onClick={testConnection}
            disabled={status === 'testing'}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm rounded-lg transition-colors whitespace-nowrap"
          >
            {status === 'testing' ? 'Testing...' : 'Test'}
          </button>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <span
            className={`inline-block w-2 h-2 rounded-full ${
              status === 'connected'
                ? 'bg-green-400'
                : status === 'failed'
                  ? 'bg-red-400'
                  : status === 'testing'
                    ? 'bg-yellow-400 animate-pulse'
                    : 'bg-gray-600'
            }`}
          />
          <span className={statusColor}>{statusLabel}</span>
          {errorMsg && <span className="text-red-400/70 text-xs">({errorMsg})</span>}
        </div>
      </div>
    </div>
  );
}
