/**
 * CallPage — LiveKit companion page for Pixel Agents voice + screen share.
 *
 * Opened by the extension in the default browser. Receives a short-lived
 * launch id via URL search params, then fetches the connection payload from
 * the local extension server before connecting to LiveKit.
 *
 * Uses @livekit/components-react for the room UI with:
 * - Audio enabled by default
 * - Video (camera) disabled
 * - Screen share toggle available
 * - Pixel art styling (dark theme, sharp corners)
 */

import '@livekit/components-styles';

import {
  ControlBar,
  GridLayout,
  LiveKitRoom,
  ParticipantTile,
  RoomAudioRenderer,
  useTracks,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  fetchLaunchSession,
  nextLaunchStatus,
  parseLaunchId,
  reportLaunchStatus,
  type LaunchStatus,
} from './launchSession.ts';

/** Parse launch params from URL */
function useLaunchParams() {
  return useMemo(() => {
    return {
      launchId: parseLaunchId(window.location.search),
      baseUrl: window.location.origin,
    };
  }, []);
}

/** Track listing component — shows screen shares and audio indicators */
function TrackGrid() {
  const tracks = useTracks(
    [
      { source: Track.Source.ScreenShare, withPlaceholder: false },
      { source: Track.Source.ScreenShareAudio, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );

  if (tracks.length === 0) {
    return (
      <div style={styles.emptyState}>
        <div style={styles.emptyIcon}>&#127912;</div>
        <div style={styles.emptyText}>No screen shares active</div>
        <div style={styles.emptyHint}>Click the screen share button below to share your screen</div>
      </div>
    );
  }

  return (
    <GridLayout tracks={tracks} style={styles.grid}>
      <ParticipantTile />
    </GridLayout>
  );
}

/** Main call page component */
export function CallPage() {
  const { launchId, baseUrl } = useLaunchParams();
  const [launchStatus, setLaunchStatus] = useState<LaunchStatus>('waiting-for-launch');
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [connection, setConnection] = useState<{
    token: string;
    serverUrl: string;
    roomName: string;
  } | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!launchId) {
      setLaunchStatus('launch-error');
      setLaunchError(
        'Missing launch session. This page should be opened by the Pixel Agents extension.',
      );
      return;
    }

    let disposed = false;

    void (async () => {
      try {
        const payload = await fetchLaunchSession(baseUrl, launchId);
        if (disposed) {
          return;
        }
        setConnection(payload);
        setLaunchError(null);
        setLaunchStatus((current) => nextLaunchStatus(current, 'launch-payload-loaded'));
        await reportLaunchStatus(baseUrl, launchId, { status: 'connecting' });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to load launch session.';
        if (disposed) {
          return;
        }
        setLaunchError(message);
        setLaunchStatus('launch-error');
        await reportLaunchStatus(baseUrl, launchId, { status: 'launch-error', error: message });
      }
    })();

    return () => {
      disposed = true;
    };
  }, [baseUrl, launchId]);

  const handleConnected = useCallback(() => {
    setIsConnected(true);
    setLaunchStatus((current) => nextLaunchStatus(current, 'room-connected'));
    if (launchId) {
      void reportLaunchStatus(baseUrl, launchId, { status: 'connected' });
    }
  }, [baseUrl, launchId]);

  const handleDisconnected = useCallback(() => {
    setIsConnected(false);
    if (launchStatus !== 'connected') {
      const message = 'Failed to connect to the LiveKit room.';
      setLaunchError(message);
      setLaunchStatus('launch-error');
      if (launchId) {
        void reportLaunchStatus(baseUrl, launchId, { status: 'launch-error', error: message });
      }
    }
  }, [baseUrl, launchId, launchStatus]);

  if (!launchId || launchStatus === 'launch-error') {
    return (
      <div style={styles.container}>
        <div style={styles.errorCard}>
          <div style={styles.errorTitle}>Connection Error</div>
          <div style={styles.errorBody}>
            {launchError ??
              'Missing launch session. This page should be opened by the Pixel Agents extension.'}
          </div>
          <div style={styles.errorDetail}>
            Required URL param: <code>launchId</code>
          </div>
        </div>
      </div>
    );
  }

  if (!connection) {
    return (
      <div style={styles.container}>
        <div style={styles.loadingCard}>
          <div style={styles.headerTitle}>
            <span style={styles.headerDot(false)} />
            Pixel Agents Call
          </div>
          <div style={styles.loadingText}>Waiting for launch session...</div>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <LiveKitRoom
        serverUrl={connection.serverUrl}
        token={connection.token}
        connect={true}
        audio={true}
        video={false}
        onConnected={handleConnected}
        onDisconnected={handleDisconnected}
        style={styles.room}
      >
        {/* Header */}
        <div style={styles.header}>
          <div style={styles.headerTitle}>
            <span style={styles.headerDot(isConnected)} />
            Pixel Agents Call
          </div>
          {connection.roomName && <div style={styles.headerRoom}>Room: {connection.roomName}</div>}
        </div>

        {/* Main content — screen share grid */}
        <div style={styles.content}>
          <TrackGrid />
        </div>

        {/* Invisible but renders all audio tracks */}
        <RoomAudioRenderer />

        {/* Control bar at bottom */}
        <ControlBar
          variation="verbose"
          controls={{
            microphone: true,
            camera: false,
            screenShare: true,
            leave: true,
            chat: false,
            settings: false,
          }}
          style={styles.controlBar}
        />
      </LiveKitRoom>
    </div>
  );
}

/**
 * Pixel art themed styles — dark background, sharp corners, solid borders.
 * Matches the extension's visual language.
 */
const styles = {
  container: {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column' as const,
    background: '#1e1e2e',
    color: '#cdd6f4',
  },

  room: {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column' as const,
  },

  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 16px',
    background: '#181825',
    borderBottom: '2px solid #313244',
    flexShrink: 0,
  },

  headerTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '14px',
    fontWeight: 700,
    letterSpacing: '0.5px',
  },

  headerDot: (connected: boolean) => ({
    width: '8px',
    height: '8px',
    borderRadius: '0',
    background: connected ? '#a6e3a1' : '#f38ba8',
    display: 'inline-block',
    boxShadow: connected ? '0 0 4px #a6e3a1' : '0 0 4px #f38ba8',
  }),

  headerRoom: {
    fontSize: '12px',
    color: '#6c7086',
    fontFamily: 'monospace',
  },

  content: {
    flex: 1,
    overflow: 'hidden',
    padding: '8px',
  },

  grid: {
    width: '100%',
    height: '100%',
    borderRadius: '0',
  },

  controlBar: {
    borderTop: '2px solid #313244',
    background: '#181825',
    borderRadius: '0',
    padding: '8px 16px',
  },

  emptyState: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    gap: '12px',
  },

  emptyIcon: {
    fontSize: '48px',
    opacity: 0.4,
  },

  emptyText: {
    fontSize: '16px',
    fontWeight: 600,
    color: '#a6adc8',
  },

  emptyHint: {
    fontSize: '13px',
    color: '#6c7086',
  },

  errorCard: {
    maxWidth: '480px',
    margin: 'auto',
    padding: '24px',
    background: '#181825',
    border: '2px solid #f38ba8',
    boxShadow: '2px 2px 0px #0a0a14',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '12px',
  },

  loadingCard: {
    maxWidth: '420px',
    margin: 'auto',
    padding: '24px',
    background: '#181825',
    border: '2px solid #313244',
    boxShadow: '2px 2px 0px #0a0a14',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '12px',
  },

  loadingText: {
    fontSize: '14px',
    lineHeight: '1.5',
  },

  errorTitle: {
    fontSize: '16px',
    fontWeight: 700,
    color: '#f38ba8',
  },

  errorBody: {
    fontSize: '14px',
    lineHeight: '1.5',
  },

  errorDetail: {
    fontSize: '12px',
    color: '#6c7086',
    fontFamily: 'monospace',
  },
} as const;
