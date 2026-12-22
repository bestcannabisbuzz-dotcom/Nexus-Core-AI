import React, { useState } from 'react';
import { Download, Smartphone, Share2, MoreVertical, Monitor, CheckCircle, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  /** Use 'banner' for the prominent main-view card, or 'compact' for Settings/headers */
  variant?: 'banner' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'banner' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  if (isInstalled || justInstalled) {
    if (variant === 'settings') {
      return (
        <div className="flex items-center gap-3 p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200">
          <CheckCircle className="w-6 h-6 shrink-0 text-emerald-400" />
          <div>
            <p className="text-base font-bold">App installed</p>
            <p className="text-sm text-emerald-200/80">
              You are running Nexus Core as an installed app on this device.
            </p>
          </div>
        </div>
      );
    }
    return null;
  }

  if (variant === 'banner' && dismissed) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setJustInstalled(true);
      }
      return;
    }
    setShowInstructions((prev) => !prev);
  };

  return (
    <div
      className={
        variant === 'banner'
          ? 'mb-6 rounded-3xl bg-gradient-to-br from-[#ff4e00]/20 via-[#2a1008]/90 to-[#140a05]/95 border border-[#ff4e00]/40 p-5 shadow-xl'
          : 'rounded-2xl bg-black/35 border border-white/15 p-5'
      }
      role="region"
      aria-label="Install Nexus Core app"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 shrink-0 rounded-2xl bg-[#ff4e00]/20 border border-[#ff4e00]/40 flex items-center justify-center">
            <Smartphone className="w-6 h-6 text-[#ff7a42]" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white leading-tight">
              Install Nexus Core on your device
            </h2>
            <p className="text-base text-gray-200 mt-1 leading-snug">
              Open it straight from your home screen with no browser bar. Cached screens still open offline.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleInstallClick}
            aria-label={isInstallable ? 'Install app now' : 'Install app instructions'}
            className="w-full sm:w-auto flex items-center justify-center gap-3 px-7 py-4 min-h-[56px] rounded-2xl bg-[#ff4e00] hover:bg-[#ff6321] active:scale-[0.99] text-white text-lg font-bold shadow-[0_0_24px_rgba(255,78,0,0.45)] transition-all cursor-pointer"
          >
            <Download className="w-6 h-6 shrink-0" />
            <span>Install app</span>
          </button>

          {variant === 'banner' && (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Hide install banner for now"
              className="p-3 min-h-[56px] min-w-[48px] rounded-2xl bg-white/10 hover:bg-white/20 text-gray-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Simple step-by-step instructions — always toggleable or shown directly in Settings */}
      <div className="mt-4">
        {variant === 'banner' && !showInstructions && (
          <button
            type="button"
            onClick={() => setShowInstructions(true)}
            className="text-base font-semibold text-[#ff9366] hover:text-white underline underline-offset-4 transition-colors cursor-pointer"
          >
            See simple install steps
          </button>
        )}

        {(showInstructions || variant === 'settings') && (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div
              className={`rounded-2xl p-4 border ${
                isAndroid
                  ? 'bg-[#ff4e00]/15 border-[#ff4e00]/50'
                  : 'bg-black/35 border-white/10'
              }`}
            >
              <div className="flex items-center gap-2 text-white font-bold text-base mb-2">
                <MoreVertical className="w-5 h-5 text-[#ff7a42] shrink-0" />
                <span>Android (Chrome)</span>
              </div>
              <ol className="list-decimal pl-5 space-y-1 text-base text-gray-200 leading-snug">
                <li>Tap <strong>Install app</strong> above, or tap the <strong>⋮</strong> menu.</li>
                <li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Tap <strong>Install</strong> to confirm.</li>
              </ol>
            </div>

            <div
              className={`rounded-2xl p-4 border ${
                isIOS
                  ? 'bg-[#ff4e00]/15 border-[#ff4e00]/50'
                  : 'bg-black/35 border-white/10'
              }`}
            >
              <div className="flex items-center gap-2 text-white font-bold text-base mb-2">
                <Share2 className="w-5 h-5 text-[#ff7a42] shrink-0" />
                <span>iPhone / iPad (Safari)</span>
              </div>
              <ol className="list-decimal pl-5 space-y-1 text-base text-gray-200 leading-snug">
                <li>Tap the <strong>Share</strong> button in Safari.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> in the top corner.</li>
              </ol>
            </div>

            <div
              className={`rounded-2xl p-4 border ${
                !isIOS && !isAndroid
                  ? 'bg-[#ff4e00]/15 border-[#ff4e00]/50'
                  : 'bg-black/35 border-white/10'
              }`}
            >
              <div className="flex items-center gap-2 text-white font-bold text-base mb-2">
                <Monitor className="w-5 h-5 text-[#ff7a42] shrink-0" />
                <span>Computer (Chrome / Edge)</span>
              </div>
              <ol className="list-decimal pl-5 space-y-1 text-base text-gray-200 leading-snug">
                <li>Tap <strong>Install app</strong> above.</li>
                <li>Or click the install icon on the right side of the address bar.</li>
                <li>Click <strong>Install</strong>.</li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
