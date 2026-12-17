import React from 'react';
import {
  ArrowRight,
  Film,
  FileText,
  FolderOpen,
  ImagePlay,
  Monitor,
  Smartphone,
  Square,
  Video,
  Check,
  Info,
} from 'lucide-react';
import type { AspectRatio, NavSection, Project, ServerCapabilities } from '../types';
import { formatDurationShort, formatRelativeDate, totalProjectDuration } from '../lib/format';

interface HomeViewProps {
  projects: Project[];
  server: ServerCapabilities;
  onNavigate: (section: NavSection) => void;
  onStartBlank: (ratio: AspectRatio) => void;
  onOpenProject: (id: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  projects,
  server,
  onNavigate,
  onStartBlank,
  onOpenProject,
}) => {
  const recent = projects.slice(0, 4);

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-12">
      {/* Hero Focal Anchor */}
      <section className="rounded-2xl border border-[#22293D] bg-[#111520] p-6 sm:p-10">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-violet-300">
            Free studio · No billing or API keys required
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-100 sm:text-4xl">
            Turn Hindi or English scripts into finished videos for free
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-300">
            Paste a script, split it into timed scenes with visual prompts, attach free public-domain stock clips or your own footage, add voice narration, animated 2D characters, subtitles, and background music — then export a real MP4.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('script')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg limko-gradient px-5 py-2.5 text-sm font-semibold text-white transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              Create from Script
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onStartBlank('16:9')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#2A334D] bg-[#161B29] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-[#1E2538] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Video className="w-4 h-4" />
              Open Blank Editor
            </button>
          </div>
        </div>
      </section>

      {/* Quick Start by Format */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">Start by video format</h2>
            <p className="text-sm text-slate-400">Pick an aspect ratio to open a new timeline saved locally on your device.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {(
            [
              { ratio: '9:16', label: 'Shorts & Reels', desc: 'YouTube Shorts, Instagram Reels · 720×1280', icon: Smartphone },
              { ratio: '16:9', label: 'Widescreen Video', desc: 'YouTube long videos, tutorials · 1280×720', icon: Monitor },
              { ratio: '1:1', label: 'Square Post', desc: 'Social feeds and promos · 720×720', icon: Square },
            ] as const
          ).map(({ ratio, label, desc, icon: Icon }) => (
            <button
              key={ratio}
              type="button"
              onClick={() => onStartBlank(ratio)}
              className="group flex flex-col items-start rounded-xl border border-[#22293D] bg-[#111520] p-5 text-left hover:border-violet-500/50 hover:bg-[#151A28] transition cursor-pointer"
            >
              <div className="flex w-full items-center justify-between">
                <Icon className="w-5 h-5 text-violet-300" />
                <span className="font-mono text-xs tabular-nums text-slate-400 group-hover:text-violet-300">
                  {ratio}
                </span>
              </div>
              <h3 className="mt-4 text-[15px] font-semibold text-slate-100">{label}</h3>
              <p className="mt-1 text-xs text-slate-400">{desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Direct Tools Row */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            id: 'stock' as NavSection,
            icon: Film,
            title: 'Free Stock Footage',
            text: 'Search Wikimedia Commons and NASA public-domain videos with no account or key.',
            cta: 'Browse clips',
          },
          {
            id: 'ai-video' as NavSection,
            icon: ImagePlay,
            title: 'Image to Motion',
            text: 'Turn any still photo or illustration into a smooth zoom or pan MP4 clip.',
            cta: 'Animate image',
          },
          {
            id: 'projects' as NavSection,
            icon: FolderOpen,
            title: 'Local Projects',
            text: 'Everything saves directly in browser localStorage and IndexedDB — works offline.',
            cta: `View ${projects.length} saved`,
          },
        ].map(({ id, icon: Icon, title, text, cta }) => (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            className="flex flex-col justify-between rounded-xl border border-[#22293D] bg-[#111520] p-5 text-left hover:border-[#323D5A] hover:bg-[#151A28] transition cursor-pointer"
          >
            <div>
              <Icon className="w-5 h-5 text-blue-300" />
              <h3 className="mt-3 text-[15px] font-semibold text-slate-100">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{text}</p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-violet-300">
              {cta}
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        ))}
      </section>

      {/* Recent Projects */}
      {recent.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-slate-100">Continue editing</h2>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              All projects
            </button>
          </div>
          <div className="divide-y divide-[#1D2335] rounded-xl border border-[#22293D] bg-[#111520]">
            {recent.map((proj) => (
              <button
                key={proj.id}
                type="button"
                onClick={() => onOpenProject(proj.id)}
                className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-[#161B29] transition cursor-pointer first:rounded-t-xl last:rounded-b-xl"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">{proj.title}</p>
                  <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                    {proj.aspectRatio} · {proj.scenes.length} {proj.scenes.length === 1 ? 'scene' : 'scenes'} ·{' '}
                    {formatDurationShort(totalProjectDuration(proj))} · {proj.language === 'hi' ? 'Hindi' : 'English'} ·{' '}
                    Updated {formatRelativeDate(proj.updatedAt)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 whitespace-nowrap shrink-0">
                  Edit
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Honest Free vs External AI Breakdown */}
      <section className="rounded-xl border border-[#22293D] bg-[#111520] p-6">
        <h2 className="text-base font-semibold text-slate-100">What is included for free</h2>
        <p className="mt-1 text-sm text-slate-400">
          LIMKO AI runs with zero paid subscriptions, no credit card, and no database fees. Export engine:{' '}
          <span className="text-slate-200 font-medium">
            {server.ffmpeg ? 'Native FFmpeg MP4 ready' : 'In-browser local recorder ready'}
          </span>
          .
        </p>
        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2 md:divide-x md:divide-[#22293D]">
          <ul className="space-y-2.5 text-sm text-slate-300">
            {[
              'Hindi & English script-to-scene splitter (works offline)',
              'Upload your own video, image, and audio clips (saved in IndexedDB)',
              'Free Wikimedia Commons & NASA public-domain stock video search',
              'Image-to-motion pan and zoom MP4 creation',
              'Browser SpeechSynthesis voice preview + microphone voice recording',
              'Built-in animated 2D cartoon characters, customizer & uploads',
              'Burned-in Hindi & English subtitles, transitions & 6 royalty-free tracks',
              'Real MP4 video export with progress and direct download',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <ul className="space-y-2.5 text-sm text-slate-400 md:pl-6">
            <li className="text-xs font-medium text-amber-300">
              Cannot be generated without an external AI service
            </li>
            {[
              'Text-to-video generation creating brand-new AI footage from scratch',
              'Generating photorealistic or 3D character images from a text prompt',
              'Downloading SpeechSynthesis audio directly (browsers block capturing it — record with your mic or upload MP3/WAV for voice inside the exported MP4)',
              'AI-composed custom music tracks from a prompt',
              'Cloud sync across multiple devices (use JSON export in Settings to back up projects)',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Info className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
};
