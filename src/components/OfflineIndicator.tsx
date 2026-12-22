import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="mb-5 flex items-start gap-3 rounded-2xl bg-amber-950/90 border-2 border-amber-400/70 px-5 py-4 text-amber-50 shadow-xl"
    >
      <WifiOff className="w-6 h-6 text-amber-300 shrink-0 mt-0.5" />
      <div className="space-y-1">
        <p className="text-base font-bold text-amber-200">
          You are offline
        </p>
        <p className="text-base leading-snug text-amber-50/95">
          Your saved actions and logs on this device are still visible. AI chat, links, and MacroDroid webhooks need an internet connection and will not be queued or run later without asking you first.
        </p>
      </div>
    </div>
  );
};
