import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Film,
  ImagePlay,
  Info,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AspectRatio, GeneratedClipItem, ImageMotion, Project, ServerCapabilities } from '../types';
import { uid } from '../lib/format';
import { saveBlob, uploadBlobToServer } from '../lib/storage';
import { useResolvedMedia } from '../hooks/useResolvedMedia';

interface AiVideoViewProps {
  server: ServerCapabilities;
  activeProject: Project | null;
  clips: GeneratedClipItem[];
  onSaveClip: (clip: GeneratedClipItem) => void;
  onDeleteClip: (id: string) => void;
  onAttachClipToScene: (sceneId: string, url: string, title: string, duration: number, mediaType: 'video' | 'image', motion: ImageMotion) => void;
  onNavigateStock: () => void;
}

const ClipCard: React.FC<{
  clip: GeneratedClipItem;
  scenes: Project['scenes'];
  onAttach: (sceneId: string, clip: GeneratedClipItem) => void;
  onDelete: (id: string) => void;
}> = ({ clip, scenes, onAttach, onDelete }) => {
  const src = useResolvedMedia(clip.url);
  const [targetScene, setTargetScene] = useState(scenes[0]?.id || '');

  return (
    <div className="overflow-hidden rounded-xl border border-[#22293D] bg-[#111520]">
      <div className="aspect-video bg-[#090B11] flex items-center justify-center">
        {src ? (
          <video src={src} controls playsInline muted loop className="h-full w-full object-contain" />
        ) : (
          <span className="text-xs text-slate-500">Loading clip…</span>
        )}
      </div>
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-100">{clip.title}</p>
            <p className="text-xs text-slate-400 tabular-nums">
              {clip.aspectRatio} · {clip.duration}s · {clip.motion.replace('-', ' ')} · Image-to-Motion
            </p>
          </div>
          <button
            type="button"
            onClick={() => onDelete(clip.id)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-[#1B2234] hover:text-rose-400 cursor-pointer"
            aria-label="Delete clip"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          {scenes.length > 0 && (
            <>
              <select
                value={targetScene}
                onChange={(e) => setTargetScene(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-1.5 text-xs text-slate-100"
              >
                {scenes.map((sc, i) => (
                  <option key={sc.id} value={sc.id}>
                    Scene {i + 1}: {sc.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onAttach(targetScene || scenes[0].id, clip)}
                className="inline-flex items-center gap-1 rounded-lg limko-gradient px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </>
          )}
          {src && (
            <a
              href={src}
              download={`${clip.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.mp4`}
              className="inline-flex items-center gap-1 rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E2538] whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
};

export const AiVideoView: React.FC<AiVideoViewProps> = ({
  server,
  activeProject,
  clips,
  onSaveClip,
  onDeleteClip,
  onAttachClipToScene,
  onNavigateStock,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'motion' | 'external'>('motion');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>('');
  const [clipTitle, setClipTitle] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(activeProject?.aspectRatio || '16:9');
  const [duration, setDuration] = useState(5);
  const [motion, setMotion] = useState<ImageMotion>('zoom-in');
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) {
      setError('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    setError('');
    setImageFile(f);
    setClipTitle(f.name.replace(/\.[^.]+$/, ''));
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(URL.createObjectURL(f));
  };

  const handleRenderMotion = async () => {
    if (!imageFile) {
      setError('Please upload an image first.');
      return;
    }
    setError('');
    setRendering(true);
    try {
      if (server.ffmpeg) {
        const uploadedUrl = await uploadBlobToServer(imageFile, imageFile.name);
        const res = await fetch('/api/image-to-motion', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageUrl: uploadedUrl,
            aspectRatio,
            duration,
            motion,
            quality: '720p',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
        if (!res.ok || !data.url) throw new Error(data.error || 'Could not render motion clip.');

        // Cache locally in IndexedDB so the clip survives server restarts
        const mp4Res = await fetch(data.url);
        const mp4Blob = await mp4Res.blob();
        const idbUrl = await saveBlob(mp4Blob);

        onSaveClip({
          id: uid('clip'),
          title: clipTitle.trim() || 'Motion Clip',
          url: idbUrl,
          duration,
          aspectRatio,
          motion,
          createdAt: Date.now(),
        });
      } else {
        // Static-host fallback: attach the image directly with live Ken Burns motion in editor
        const idbUrl = await saveBlob(imageFile);
        if (activeProject && activeProject.scenes.length > 0) {
          onAttachClipToScene(
            activeProject.scenes[0].id,
            idbUrl,
            clipTitle.trim() || 'Animated Image',
            duration,
            'image',
            motion
          );
        } else {
          throw new Error('Server FFmpeg is unavailable in static mode. Add images directly inside the Video Editor to apply Ken Burns motion during browser export.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Motion rendering failed.');
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">AI Video & Motion</h1>
          <p className="mt-1 text-sm text-slate-400">
            Animate still images into real MP4 motion clips for free, or review which AI video features require an external paid service.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-[#22293D] bg-[#111520] p-1">
          <button
            type="button"
            onClick={() => setTab('motion')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'motion' ? 'bg-[#1D2438] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Image to Motion (Free)
          </button>
          <button
            type="button"
            onClick={() => setTab('external')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'external' ? 'bg-[#1D2438] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Generative Text-to-Video
          </button>
        </div>
      </div>

      {tab === 'motion' ? (
        <div className="space-y-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 rounded-xl border border-[#22293D] bg-[#111520] p-6">
            <div className="lg:col-span-6 space-y-4">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex aspect-video w-full flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#303B59] bg-[#0D1018] hover:border-violet-500/60 transition cursor-pointer"
              >
                {imagePreview ? (
                  <img src={imagePreview} alt="Selected source" className="h-full w-full object-contain" />
                ) : (
                  <div className="flex flex-col items-center gap-2 p-6 text-center">
                    <Upload className="w-6 h-6 text-violet-300" />
                    <p className="text-sm font-medium text-slate-200">Choose an image to animate</p>
                    <p className="text-xs text-slate-400">PNG, JPG, or WebP · Rendered locally with FFmpeg</p>
                  </div>
                )}
              </button>
              <p className="text-xs text-slate-400">
                Transparent label: This creates real smooth pan and zoom motion (Ken Burns effect) from your image. It does not invent new AI video pixels.
              </p>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <div>
                <label htmlFor="itm-title" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Clip title
                </label>
                <input
                  id="itm-title"
                  type="text"
                  value={clipTitle}
                  onChange={(e) => setClipTitle(e.target.value)}
                  placeholder="My motion clip"
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="itm-ratio" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Aspect ratio
                  </label>
                  <select
                    id="itm-ratio"
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                    className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Portrait</option>
                    <option value="1:1">1:1 Square</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="itm-motion" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Camera motion
                  </label>
                  <select
                    id="itm-motion"
                    value={motion}
                    onChange={(e) => setMotion(e.target.value as ImageMotion)}
                    className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="zoom-in">Slow Zoom In</option>
                    <option value="zoom-out">Slow Zoom Out</option>
                    <option value="pan-right">Pan Left to Right</option>
                    <option value="pan-left">Pan Right to Left</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-slate-300 mb-1">
                  <label htmlFor="itm-dur">Duration</label>
                  <span className="font-mono tabular-nums text-slate-400">{duration}s</span>
                </div>
                <input
                  id="itm-dur"
                  type="range"
                  min={2}
                  max={12}
                  step={1}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="w-full accent-violet-600"
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                disabled={rendering || !imageFile}
                onClick={() => void handleRenderMotion()}
                className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg limko-gradient px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50 cursor-pointer"
              >
                {rendering ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Rendering MP4…
                  </>
                ) : (
                  <>
                    <ImagePlay className="w-4 h-4" />
                    {server.ffmpeg ? 'Render Free MP4 Clip' : 'Add Animated Image to Scene 1'}
                  </>
                )}
              </button>
            </div>
          </div>

          <section className="space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              Rendered motion clips ({clips.length})
            </h2>
            {clips.length === 0 ? (
              <div className="rounded-xl border border-[#22293D] bg-[#111520] p-8 text-center text-sm text-slate-400">
                No motion clips rendered yet. Upload a photo above to create a smooth MP4 clip stored in your browser.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {clips.map((c) => (
                  <ClipCard
                    key={c.id}
                    clip={c}
                    scenes={activeProject?.scenes || []}
                    onDelete={onDeleteClip}
                    onAttach={(sceneId, item) =>
                      onAttachClipToScene(sceneId, item.url, item.title, item.duration, 'video', 'none')
                    }
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="rounded-xl border border-[#22293D] bg-[#111520] p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3">
            <Info className="w-5 h-5 text-amber-400 mt-0.5 shrink-0" />
            <div className="space-y-2 max-w-2xl">
              <h2 className="text-base font-semibold text-slate-100">
                Requires an external paid AI video service
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Generating brand-new moving video frames purely from a text prompt (AI text-to-video or AI image-to-video) requires dedicated cloud GPUs and paid video model credits. LIMKO AI is running in 100% free mode, so paid AI video generation is disabled and no fake AI videos are shown.
              </p>
              <p className="text-sm text-slate-400">
                No billing account, credit card, or API key is requested. To build complete real videos for free right now:
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={onNavigateStock}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg limko-gradient px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Film className="w-4 h-4" />
              Search Free Stock Videos
            </button>
            <button
              type="button"
              onClick={() => setTab('motion')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#2A334D] bg-[#161B29] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-[#1E2538] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImagePlay className="w-4 h-4" />
              Use Free Image-to-Motion
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
