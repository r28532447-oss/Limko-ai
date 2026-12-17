import React, { useEffect, useState } from 'react';
import { Check, HardDrive, Info, Trash2 } from 'lucide-react';
import type { AspectRatio, ScriptLanguage, ServerCapabilities, StudioSettings, VideoQuality } from '../types';
import type { BrowserVoiceInfo } from '../lib/speech';
import { estimateStorageUsage } from '../lib/storage';
import { formatBytes } from '../lib/format';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface SettingsViewProps {
  settings: StudioSettings;
  voices: BrowserVoiceInfo[];
  server: ServerCapabilities;
  onUpdateSettings: (next: StudioSettings) => void;
  onCleanUnusedMedia: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  voices,
  server,
  onUpdateSettings,
  onCleanUnusedMedia,
}) => {
  const [usage, setUsage] = useState<{ usedBytes: number; quotaBytes: number } | null>(null);
  const [cleaning, setCleaning] = useState(false);

  const refreshUsage = () => {
    void estimateStorageUsage().then(setUsage);
  };

  useEffect(() => {
    refreshUsage();
  }, []);

  const handleClean = async () => {
    setCleaning(true);
    try {
      await onCleanUnusedMedia();
      refreshUsage();
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          All defaults are saved locally in your browser. LIMKO AI requires zero paid API keys, no credit card, and no billing account.
        </p>
      </div>

      {/* Defaults */}
      <section className="rounded-xl border border-[#22293D] bg-[#111520] p-6 space-y-5">
        <h2 className="text-base font-semibold text-slate-100">Default video settings</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-lang" className="block text-xs font-medium text-slate-300 mb-1.5">
              Default script language
            </label>
            <select
              id="set-lang"
              value={settings.defaultLanguage}
              onChange={(e) => onUpdateSettings({ ...settings, defaultLanguage: e.target.value as ScriptLanguage })}
              className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-sm text-slate-100"
            >
              <option value="auto">Auto-detect (Hindi / English)</option>
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-ratio" className="block text-xs font-medium text-slate-300 mb-1.5">
              Default video format
            </label>
            <select
              id="set-ratio"
              value={settings.defaultAspectRatio}
              onChange={(e) => onUpdateSettings({ ...settings, defaultAspectRatio: e.target.value as AspectRatio })}
              className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-sm text-slate-100"
            >
              <option value="9:16">9:16 — Shorts & Reels</option>
              <option value="16:9">16:9 — YouTube Landscape</option>
              <option value="1:1">1:1 — Square</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-qual" className="block text-xs font-medium text-slate-300 mb-1.5">
              Default export quality
            </label>
            <select
              id="set-qual"
              value={settings.defaultQuality}
              onChange={(e) => onUpdateSettings({ ...settings, defaultQuality: e.target.value as VideoQuality })}
              className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-sm text-slate-100"
            >
              <option value="480p">480p — Fast & lightweight</option>
              <option value="720p">720p — Balanced HD</option>
              <option value="1080p">1080p — Full HD (Server FFmpeg)</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-engine" className="block text-xs font-medium text-slate-300 mb-1.5">
              Export engine
            </label>
            <select
              id="set-engine"
              value={settings.preferredExportEngine}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  preferredExportEngine: e.target.value as StudioSettings['preferredExportEngine'],
                })
              }
              className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-sm text-slate-100"
            >
              <option value="auto">Automatic (Native FFmpeg when available)</option>
              <option value="server">Native FFmpeg Server (Universal MP4)</option>
              <option value="browser">In-Browser Local Recorder (Offline / Static)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Default Voice */}
      <section className="rounded-xl border border-[#22293D] bg-[#111520] p-6 space-y-5">
        <h2 className="text-base font-semibold text-slate-100">Default preview voice</h2>
        <div>
          <label htmlFor="set-voice" className="block text-xs font-medium text-slate-300 mb-1.5">
            Device SpeechSynthesis voice
          </label>
          <select
            id="set-voice"
            value={settings.defaultVoiceName}
            onChange={(e) => onUpdateSettings({ ...settings, defaultVoiceName: e.target.value })}
            className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-sm text-slate-100"
          >
            <option value="">Auto-select best voice for script language</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.name}>
                {v.name} · {v.lang}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1">
              <span>Speed</span>
              <span className="font-mono tabular-nums text-slate-400">{settings.defaultVoiceRate.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.05}
              value={settings.defaultVoiceRate}
              onChange={(e) => onUpdateSettings({ ...settings, defaultVoiceRate: Number(e.target.value) })}
              className="w-full accent-violet-600"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1">
              <span>Pitch</span>
              <span className="font-mono tabular-nums text-slate-400">{settings.defaultVoicePitch.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={settings.defaultVoicePitch}
              onChange={(e) => onUpdateSettings({ ...settings, defaultVoicePitch: Number(e.target.value) })}
              className="w-full accent-violet-600"
            />
          </div>
        </div>
      </section>

      {/* Free Services & Capabilities (Read-only, no API key inputs) */}
      <section className="rounded-xl border border-[#22293D] bg-[#111520] p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-100">Free runtime capabilities</h2>
        <div className="divide-y divide-[#1D2335] text-sm">
          {[
            {
              name: 'Script-to-Scene Engine',
              status: 'Active · Local & Offline',
              note: 'Splits Hindi and English scripts into scenes with visual descriptions in your browser.',
              ok: true,
            },
            {
              name: 'Free Stock Video (Wikimedia Commons & NASA)',
              status: 'Active · No API Key',
              note: server.pexelsConfigured
                ? 'Wikimedia Commons, NASA, and server-configured Pexels are active.'
                : 'Public-domain and Creative Commons clips ready with no login or key.',
              ok: true,
            },
            {
              name: 'Voice Narration (Browser SpeechSynthesis & Mic)',
              status: 'Active · Free',
              note: 'Live Hindi/English SpeechSynthesis preview plus free local microphone recording & audio upload.',
              ok: true,
            },
            {
              name: 'MP4 Video Rendering',
              status: server.ffmpeg ? 'Active · Native FFmpeg (MP4)' : 'Active · In-Browser Recorder',
              note: server.ffmpeg
                ? 'Combines videos, transitions, character overlays, Hindi/English subtitles, voice, and music.'
                : 'Running in static browser mode using local Canvas + MediaRecorder export.',
              ok: true,
            },
            {
              name: 'Project Storage',
              status: 'Active · localStorage & IndexedDB',
              note: 'All projects, uploaded clips, and recordings stay privately in this browser with no database fees.',
              ok: true,
            },
            {
              name: 'External Paid AI Generation (Text-to-Video / Prompt-to-Image / AI Music)',
              status: 'Disabled · Not Included',
              note: 'Requires an external paid AI service and billing account. LIMKO AI never asks you for payment or keys.',
              ok: false,
            },
          ].map((row) => (
            <div key={row.name} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
              <div className="min-w-0">
                <p className="font-medium text-slate-100">{row.name}</p>
                <p className="text-xs text-slate-400 mt-0.5">{row.note}</p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  row.ok ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {row.ok ? <Check className="w-3.5 h-3.5" /> : <Info className="w-3.5 h-3.5" />}
                {row.status}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Local Storage & PWA */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <section className="rounded-xl border border-[#22293D] bg-[#111520] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-violet-300" />
            <h2 className="text-base font-semibold text-slate-100">Browser storage</h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            {usage
              ? `Using ${formatBytes(usage.usedBytes)} of ${formatBytes(usage.quotaBytes)} available on this device.`
              : 'Uploaded clips and recordings are stored locally in IndexedDB.'}
          </p>
          <button
            type="button"
            disabled={cleaning}
            onClick={() => void handleClean()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2A334D] bg-[#161B29] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] cursor-pointer disabled:opacity-60"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {cleaning ? 'Cleaning…' : 'Remove unused media cache'}
          </button>
        </section>

        <section className="rounded-xl border border-[#22293D] bg-[#111520] p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Install & free hosting</h2>
          <p className="text-xs leading-relaxed text-slate-400">
            LIMKO AI is a Progressive Web App. Install it on Android or desktop Chrome for a full-screen window and offline access to your workspace.
          </p>
          <PWAInstallButton variant="settings" />
        </section>
      </div>
    </div>
  );
};
