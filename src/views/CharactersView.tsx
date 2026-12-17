import React, { useRef, useState } from 'react';
import {
  Download,
  Info,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CharacterAsset, Project, SvgCharacterConfig } from '../types';
import { DEFAULT_CUSTOM_SVG } from '../data/catalog';
import { uid } from '../lib/format';
import { saveBlob } from '../lib/storage';
import { renderSvgCharacterToPngBlob } from '../lib/svgCharacter';
import { CharacterAvatar, SvgCartoonCharacter } from '../components/CharacterAvatar';

interface CharactersViewProps {
  characters: CharacterAsset[];
  activeProject: Project | null;
  onAddCharacter: (char: CharacterAsset) => void;
  onDeleteCharacter: (id: string) => void;
  onAssignCharacterToScene: (sceneId: string, characterId: string) => void;
  onNotify: (msg: string) => void;
}

const SKIN_SWATCHES = ['#F5D0B5', '#E0AC82', '#C6865A', '#9A603B', '#6E3F24'];
const HAIR_SWATCHES = ['#14121D', '#2D201A', '#5C3A21', '#8B5A2B', '#475569', '#6D28D9'];
const SHIRT_SWATCHES = ['#7C3AED', '#4F46E5', '#2563EB', '#0F766E', '#BE123C', '#334155', '#B45309'];
const ACCENT_SWATCHES = ['#C4B5FD', '#93C5FD', '#FDE68A', '#99F6E4', '#FDA4AF', '#E2E8F0'];

export const CharactersView: React.FC<CharactersViewProps> = ({
  characters,
  activeProject,
  onAddCharacter,
  onDeleteCharacter,
  onAssignCharacterToScene,
  onNotify,
}) => {
  const uploadRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'library' | 'builder'>('library');
  const [filter, setFilter] = useState<'all' | 'svg-2d' | 'static' | 'custom'>('all');
  const [targetSceneId, setTargetSceneId] = useState(activeProject?.scenes[0]?.id || '');

  // Customizer state
  const [customName, setCustomName] = useState('Custom Host');
  const [customRole, setCustomRole] = useState('2D Narrator');
  const [cfg, setCfg] = useState<SvgCharacterConfig>({ ...DEFAULT_CUSTOM_SVG });
  const [talkingPreview, setTalkingPreview] = useState(false);

  const visibleChars = characters.filter((c) => {
    if (filter === 'svg-2d') return c.kind === 'svg-2d';
    if (filter === 'static') return c.kind === 'image-2d' || c.kind === 'image-3d';
    if (filter === 'custom') return !c.builtIn;
    return true;
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    if (!isImage && !isVideo) {
      onNotify('Upload a PNG, JPG, WebP image or MP4/WebM/MOV animated character clip.');
      return;
    }
    const idbUrl = await saveBlob(file);
    const name = file.name.replace(/\.[^.]+$/, '').slice(0, 32) || 'Uploaded Character';
    onAddCharacter({
      id: uid('char'),
      name,
      role: 'Custom Upload',
      kind: isVideo ? 'uploaded-video' : 'uploaded-image',
      mediaLabel: isVideo ? 'Uploaded Video' : 'Static Image',
      imageUrl: idbUrl,
      builtIn: false,
    });
    onNotify(`Added “${name}” to your character library.`);
  };

  const handleSaveCustom = () => {
    const name = customName.trim() || 'Custom Host';
    onAddCharacter({
      id: uid('char'),
      name,
      role: customRole.trim() || '2D Narrator',
      kind: 'svg-2d',
      mediaLabel: 'Animated 2D Cartoon',
      svgConfig: { ...cfg },
      builtIn: false,
    });
    onNotify(`Saved “${name}” to your character library.`);
    setTab('library');
  };

  const handleDownloadPng = async () => {
    try {
      const blob = await renderSvgCharacterToPngBlob(cfg, true, 3);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(customName || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      onNotify('Could not export PNG.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">Characters</h1>
          <p className="mt-1 text-sm text-slate-400">
            Free built-in animated 2D cartoon characters, studio portraits, a live 2D customizer, and custom image or video uploads.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[#22293D] bg-[#111520] p-1">
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'library' ? 'bg-[#1D2438] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Library ({characters.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('builder')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'builder' ? 'bg-[#1D2438] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              2D Customizer
            </button>
          </div>
          <input
            ref={uploadRef}
            type="file"
            accept="image/*,video/mp4,video/webm,video/quicktime"
            onChange={(e) => void handleUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E2538] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload
          </button>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-[#2A3147] bg-[#111520] p-4 text-xs text-slate-300">
        <Info className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
        <span>
          <strong className="text-slate-100 font-medium">Static vs. animated:</strong> Each card states whether it is an <strong className="text-slate-100 font-medium">Animated 2D Cartoon</strong> (blinks and moves while narrating in preview, floats/bounces in MP4 export), a <strong className="text-slate-100 font-medium">Static Image</strong>, or an <strong className="text-slate-100 font-medium">Uploaded Video</strong>. Generating brand-new AI character images from a text prompt requires an external paid image API and is disabled in free mode.
        </span>
      </div>

      {tab === 'library' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-[#111520] p-1 border border-[#22293D]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'svg-2d', label: 'Animated 2D' },
                  { id: 'static', label: '2D & 3D Portraits' },
                  { id: 'custom', label: 'My Custom' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    filter === f.id ? 'bg-[#1D2438] text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {activeProject && activeProject.scenes.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Add to:</span>
                <select
                  value={targetSceneId || activeProject.scenes[0].id}
                  onChange={(e) => setTargetSceneId(e.target.value)}
                  className="rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-1.5 text-xs text-slate-100 max-w-[200px]"
                >
                  {activeProject.scenes.map((sc, i) => (
                    <option key={sc.id} value={sc.id}>
                      Scene {i + 1}: {sc.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {visibleChars.length === 0 ? (
            <div className="rounded-xl border border-[#22293D] bg-[#111520] p-10 text-center text-sm text-slate-400">
              No custom characters saved yet. Create one in the 2D Customizer or upload an image/video above.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {visibleChars.map((ch) => (
                <div
                  key={ch.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-[#22293D] bg-[#111520]"
                >
                  <div className="aspect-[3/4] bg-[#161B29] overflow-hidden flex items-center justify-center">
                    <CharacterAvatar
                      character={ch}
                      className={ch.kind === 'svg-2d' ? 'w-full h-full object-contain' : 'w-full h-full object-cover object-top'}
                    />
                  </div>
                  <div className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-100">{ch.name}</p>
                        <p className="text-xs text-slate-400 truncate">
                          {ch.role} · {ch.mediaLabel}
                        </p>
                      </div>
                      {!ch.builtIn && (
                        <button
                          type="button"
                          onClick={() => onDeleteCharacter(ch.id)}
                          className="rounded-md p-1 text-slate-400 hover:bg-[#1B2234] hover:text-rose-400 cursor-pointer"
                          aria-label={`Delete ${ch.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onAssignCharacterToScene(targetSceneId || activeProject?.scenes[0]?.id || '', ch.id)
                      }
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] py-2 text-xs font-medium text-slate-100 hover:border-violet-500/60 hover:bg-[#1E2538] transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {activeProject?.scenes.length ? 'Add to Scene' : 'Use in New Project'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 rounded-xl border border-[#22293D] bg-[#111520] p-6">
          {/* Preview */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center gap-4 rounded-xl bg-[#0D1018] p-6 border border-[#1E2436]">
            <div className={`w-56 ${talkingPreview ? 'animate-char-talk' : 'animate-char-float'}`}>
              <SvgCartoonCharacter config={cfg} talking={talkingPreview} transparent className="w-full h-auto" />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setTalkingPreview((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  talkingPreview
                    ? 'border-violet-500/60 bg-violet-500/15 text-violet-200'
                    : 'border-[#262F47] bg-[#161B29] text-slate-300'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                {talkingPreview ? 'Stop Talk Preview' : 'Preview Talking'}
              </button>
              <button
                type="button"
                onClick={() => setCfg({ ...DEFAULT_CUSTOM_SVG })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          {/* Controls */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ch-name" className="block text-xs font-medium text-slate-300 mb-1">
                  Character name
                </label>
                <input
                  id="ch-name"
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  maxLength={32}
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="ch-role" className="block text-xs font-medium text-slate-300 mb-1">
                  Role label
                </label>
                <input
                  id="ch-role"
                  type="text"
                  value={customRole}
                  onChange={(e) => setCustomRole(e.target.value)}
                  maxLength={32}
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-sm text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Hair style</label>
                <select
                  value={cfg.hairStyle}
                  onChange={(e) => setCfg({ ...cfg, hairStyle: e.target.value as SvgCharacterConfig['hairStyle'] })}
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-2 text-xs text-slate-100"
                >
                  <option value="short">Short</option>
                  <option value="wavy">Wavy long</option>
                  <option value="bun">Top bun</option>
                  <option value="spiky">Spiky</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Expression</label>
                <select
                  value={cfg.expression}
                  onChange={(e) => setCfg({ ...cfg, expression: e.target.value as SvgCharacterConfig['expression'] })}
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-2 text-xs text-slate-100"
                >
                  <option value="smile">Smile</option>
                  <option value="warm">Warm</option>
                  <option value="excited">Excited</option>
                  <option value="calm">Calm</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Accessory</label>
                <select
                  value={cfg.accessory}
                  onChange={(e) => setCfg({ ...cfg, accessory: e.target.value as SvgCharacterConfig['accessory'] })}
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-2 text-xs text-slate-100"
                >
                  <option value="none">None</option>
                  <option value="headset">Mic headset</option>
                  <option value="tie">Tie</option>
                  <option value="scarf">Scarf</option>
                </select>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.glasses}
                onChange={(e) => setCfg({ ...cfg, glasses: e.target.checked })}
                className="h-4 w-4 rounded accent-violet-600"
              />
              Wear glasses
            </label>

            {(
              [
                { label: 'Skin tone', key: 'skin', list: SKIN_SWATCHES },
                { label: 'Hair color', key: 'hair', list: HAIR_SWATCHES },
                { label: 'Outfit color', key: 'shirt', list: SHIRT_SWATCHES },
                { label: 'Accent color', key: 'accent', list: ACCENT_SWATCHES },
              ] as const
            ).map(({ label, key, list }) => (
              <div key={key} className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">{label}</span>
                <div className="flex flex-wrap items-center gap-2">
                  {list.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setCfg({ ...cfg, [key]: hex })}
                      className={`h-7 w-7 rounded-full border-2 cursor-pointer transition ${
                        cfg[key] === hex ? 'border-white scale-110' : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`${label} ${hex}`}
                    />
                  ))}
                </div>
              </div>
            ))}

            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleSaveCustom}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg limko-gradient px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save to Character Library
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPng()}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#2A334D] bg-[#161B29] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Transparent PNG
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
