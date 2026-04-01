import { useConfigStore } from '../../stores';

export function SoundSettings() {
  const soundEnabled = useConfigStore((s) => s.soundEnabled);
  const desktopNotifications = useConfigStore((s) => s.desktopNotifications);
  const setSoundEnabled = useConfigStore((s) => s.setSoundEnabled);
  const setDesktopNotifications = useConfigStore((s) => s.setDesktopNotifications);

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">
        Sound &amp; Notifications
      </h3>

      <div className="space-y-3">
        {/* Sound toggle */}
        <label className="flex items-center justify-between cursor-pointer group">
          <div>
            <span className="text-sm text-gray-200">Sound effects</span>
            <p className="text-xs text-gray-500">Play sounds for agent events</p>
          </div>
          <button
            role="switch"
            aria-checked={soundEnabled}
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={`relative w-11 h-6 rounded-full transition-colors ${
              soundEnabled ? 'bg-blue-600' : 'bg-gray-600'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                soundEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </label>

        {/* Desktop notifications toggle */}
        <label className="flex items-center justify-between cursor-pointer group">
          <div>
            <span className="text-sm text-gray-200">Desktop notifications</span>
            <p className="text-xs text-gray-500">Browser notifications for important events</p>
          </div>
          <button
            role="switch"
            aria-checked={desktopNotifications}
            onClick={() => {
              if (!desktopNotifications && 'Notification' in window) {
                Notification.requestPermission().then((perm) => {
                  if (perm === 'granted') {
                    setDesktopNotifications(true);
                  }
                });
              } else {
                setDesktopNotifications(!desktopNotifications);
              }
            }}
            className={`relative w-11 h-6 rounded-full transition-colors ${
              desktopNotifications ? 'bg-blue-600' : 'bg-gray-600'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                desktopNotifications ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </label>
      </div>
    </div>
  );
}
