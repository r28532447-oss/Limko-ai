import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

type InstallVariant = 'header' | 'sidebar' | 'settings';

export const PWAInstallButton: React.FC<{ variant?: InstallVariant }> = ({ variant = 'sidebar' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
          <Check className="w-3.5 h-3.5" />
          Installed as standalone app
        </span>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const result = await install();
      if (result === 'unavailable') setShowGuide(true);
    } else {
      setShowGuide(true);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const buttonClass =
    variant === 'settings'
      ? 'inline-flex min-h-[40px] items-center gap-2 rounded-lg limko-gradient px-4 py-2 text-sm font-medium text-white transition whitespace-nowrap shrink-0 cursor-pointer'
      : variant === 'header'
      ? 'inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/10 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-violet-100 hover:bg-violet-500/20 transition whitespace-nowrap shrink-0 cursor-pointer'
      : 'flex w-full min-h-[38px] items-center justify-center gap-2 rounded-lg border border-violet-500/35 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-100 hover:bg-violet-500/20 transition whitespace-nowrap shrink-0 cursor-pointer';

  const modal =
    showGuide && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-[#262F47] bg-[#111520] p-6"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="install-guide-title"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl limko-gradient text-white shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 id="install-guide-title" className="text-base font-semibold text-slate-100">
                      Install LIMKO AI
                    </h3>
                    <p className="text-xs text-slate-400">Add to your device home screen</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="rounded-md p-1 text-slate-400 hover:bg-[#1A2030] hover:text-slate-100 cursor-pointer"
                  aria-label="Close install instructions"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe && (
                <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200 space-y-2">
                  <p>
                    Browsers block one-tap app install inside an embedded preview. Copy the app link and open it directly in {isIOS ? 'Safari' : 'Chrome'}.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/20 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Link copied' : 'Copy app link'}
                  </button>
                </div>
              )}

              {isIOS ? (
                <ol className="mt-4 space-y-2.5 text-sm text-slate-300 list-decimal list-inside">
                  <li>Open LIMKO AI in Safari.</li>
                  <li>Tap the <strong className="text-slate-100 font-medium">Share</strong> button at the bottom.</li>
                  <li>Scroll down and tap <strong className="text-slate-100 font-medium">Add to Home Screen</strong>, then <strong className="text-slate-100 font-medium">Add</strong>.</li>
                </ol>
              ) : isAndroid ? (
                <ol className="mt-4 space-y-2.5 text-sm text-slate-300 list-decimal list-inside">
                  <li>Open LIMKO AI directly in <strong className="text-slate-100 font-medium">Google Chrome</strong>.</li>
                  <li>Tap the menu (<strong className="text-slate-100 font-medium">⋮</strong>) in the top-right corner.</li>
                  <li>Tap <strong className="text-slate-100 font-medium">Install app</strong> (or <strong className="text-slate-100 font-medium">Add to Home screen</strong>) and confirm.</li>
                </ol>
              ) : (
                <ol className="mt-4 space-y-2.5 text-sm text-slate-300 list-decimal list-inside">
                  <li>Open LIMKO AI directly in Chrome or Edge.</li>
                  <li>Click the <strong className="text-slate-100 font-medium">Install</strong> icon on the right side of the address bar (or open the browser menu).</li>
                  <li>Click <strong className="text-slate-100 font-medium">Install</strong> to add LIMKO AI as an app.</li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full rounded-lg border border-[#2A334D] bg-[#161B29] py-2.5 text-sm font-medium text-slate-100 hover:bg-[#1E2538] cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={buttonClass}
        aria-label="Install LIMKO AI app"
      >
        {isInstallable || variant !== 'sidebar' ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        {variant === 'header' ? (
          <>
            <span className="sm:hidden">Install</span>
            <span className="hidden sm:inline">Install App</span>
          </>
        ) : (
          <span>Install App</span>
        )}
      </button>
      {modal}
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
