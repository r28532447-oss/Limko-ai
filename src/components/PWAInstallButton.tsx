import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'sidebar' | 'settings' }> = ({ variant = 'sidebar' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <span className="text-xs text-emerald-400 font-medium">
          Installed as standalone app
        </span>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  if (variant === 'sidebar' && !isInstallable && !isIOS) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          variant === 'settings'
            ? 'inline-flex items-center gap-2 rounded-lg limko-gradient px-4 py-2 text-sm font-medium text-white transition whitespace-nowrap shrink-0 cursor-pointer'
            : 'flex w-full items-center justify-center gap-2 rounded-lg border border-[#2A334D] bg-[#161B29] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1D2436] transition whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        {isInstallable ? <Download className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
        {isInstallable ? 'Install App' : isIOS ? 'Install on iOS' : 'How to Install'}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#262F47] bg-[#111520] p-6">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-base font-semibold text-slate-100">Install LIMKO AI</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-[#1A2030] hover:text-slate-100 cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-3 space-y-2 text-sm text-slate-300 list-decimal list-inside">
                <li>Tap the Share button in Safari.</li>
                <li>Scroll down and tap Add to Home Screen.</li>
                <li>Tap Add to launch LIMKO AI full-screen.</li>
              </ol>
            ) : (
              <ol className="mt-3 space-y-2 text-sm text-slate-300 list-decimal list-inside">
                <li>Open LIMKO AI directly in Google Chrome (outside embedded frames).</li>
                <li>On Android: tap the Chrome menu (three dots) and choose Add to Home screen / Install app.</li>
                <li>On Desktop: click the Install icon in the Chrome address bar.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg border border-[#2A334D] bg-[#161B29] py-2 text-sm font-medium text-slate-100 hover:bg-[#1E2538] cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineBanner: React.FC = () => {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-[#1B1710] px-3.5 py-2 text-xs font-medium text-amber-200">
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Offline — local projects, scripts, voice preview, and browser editing remain available.</span>
    </div>
  );
};
