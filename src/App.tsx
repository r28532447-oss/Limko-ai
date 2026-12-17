import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Film,
  FolderOpen,
  Home,
  ImagePlay,
  Menu,
  Mic,
  Settings,
  Users,
  Video,
  X,
  Download,
} from 'lucide-react';
import type {
  AspectRatio,
  CharacterAsset,
  ExportJobState,
  GeneratedClipItem,
  ImageMotion,
  MusicTrack,
  NavSection,
  Project,
  ServerCapabilities,
  StockClip,
  StudioSettings,
  VideoQuality,
} from './types';
import { BUILTIN_CHARACTERS, BUILTIN_MUSIC } from './data/catalog';
import { createEmptyProject, createEmptyScene, uid } from './lib/format';
import {
  clearUnusedBlobs,
  loadCustomCharacters,
  loadCustomMusic,
  loadMotionClips,
  loadProjects,
  loadSettings,
  saveCustomCharacters,
  saveCustomMusic,
  saveMotionClips,
  saveProjects,
  saveSettings,
} from './lib/storage';
import { subscribeVoices, type BrowserVoiceInfo } from './lib/speech';
import { exportViaBrowser, exportViaServer } from './lib/exporter';
import { LimkoLogo } from './components/LimkoLogo';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { ExportModal } from './components/ExportModal';
import { HomeView } from './views/HomeView';
import { ScriptToVideoView } from './views/ScriptToVideoView';
import { AiVideoView } from './views/AiVideoView';
import { StockVideoView } from './views/StockVideoView';
import { VoiceView } from './views/VoiceView';
import { CharactersView } from './views/CharactersView';
import { EditorView } from './views/EditorView';
import { ProjectsView } from './views/ProjectsView';
import { SettingsView } from './views/SettingsView';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Create New Video', icon: Home },
  { id: 'script', label: 'Script to Video', icon: FileText },
  { id: 'ai-video', label: 'AI Video Generator', icon: ImagePlay },
  { id: 'stock', label: 'Stock Videos', icon: Film },
  { id: 'voice', label: 'Voice Generator', icon: Mic },
  { id: 'characters', label: 'Characters', icon: Users },
  { id: 'editor', label: 'Video Editor', icon: Video },
  { id: 'projects', label: 'My Projects', icon: FolderOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const INITIAL_EXPORT_STATE: ExportJobState = {
  active: false,
  engine: 'server',
  status: 'idle',
  progress: 0,
  stage: '',
};

export default function App() {
  const [section, setSection] = useState<NavSection>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<StudioSettings>(() => loadSettings());
  const [projects, setProjects] = useState<Project[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => loadProjects()[0]?.id || null);
  const [selectedSceneId, setSelectedSceneId] = useState<string>('');
  const [customCharacters, setCustomCharacters] = useState<CharacterAsset[]>(() => loadCustomCharacters());
  const [customMusic, setCustomMusic] = useState<MusicTrack[]>(() => loadCustomMusic());
  const [motionClips, setMotionClips] = useState<GeneratedClipItem[]>(() => loadMotionClips());

  const [voices, setVoices] = useState<BrowserVoiceInfo[]>([]);
  const [server, setServer] = useState<ServerCapabilities>({
    checked: false,
    available: false,
    ffmpeg: false,
    pexelsConfigured: false,
  });

  const [exportOpen, setExportOpen] = useState(false);
  const [exportState, setExportState] = useState<ExportJobState>(INITIAL_EXPORT_STATE);
  const exportAbortRef = useRef<AbortController | null>(null);

  const [toast, setToast] = useState<string>('');
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 4200);
  }, []);

  const allCharacters = useMemo(() => [...BUILTIN_CHARACTERS, ...customCharacters], [customCharacters]);
  const allMusic = useMemo(() => [...BUILTIN_MUSIC, ...customMusic], [customMusic]);
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || null,
    [projects, activeProjectId]
  );

  // Sync selectedSceneId when active project changes
  useEffect(() => {
    if (!activeProject) {
      setSelectedSceneId('');
      return;
    }
    if (!activeProject.scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(activeProject.scenes[0]?.id || '');
    }
  }, [activeProject, selectedSceneId]);

  // Auto-save to localStorage
  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveCustomCharacters(customCharacters);
  }, [customCharacters]);

  useEffect(() => {
    saveCustomMusic(customMusic);
  }, [customMusic]);

  useEffect(() => {
    saveMotionClips(motionClips);
  }, [motionClips]);

  // Load device SpeechSynthesis voices
  useEffect(() => {
    return subscribeVoices(setVoices);
  }, []);

  // Probe optional local Express/FFmpeg server
  useEffect(() => {
    let active = true;
    fetch('/api/health', { signal: AbortSignal.timeout(4000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; ffmpeg?: boolean; pexelsConfigured?: boolean } | null) => {
        if (!active) return;
        setServer({
          checked: true,
          available: Boolean(data?.ok),
          ffmpeg: Boolean(data?.ffmpeg),
          pexelsConfigured: Boolean(data?.pexelsConfigured),
        });
      })
      .catch(() => {
        if (!active) return;
        setServer({ checked: true, available: false, ffmpeg: false, pexelsConfigured: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const navigate = (next: NavSection) => {
    if (next === 'editor' && !activeProject) {
      if (projects.length > 0) {
        setActiveProjectId(projects[0].id);
      } else {
        const blank = createEmptyProject('Untitled Video', settings, true);
        setProjects([blank]);
        setActiveProjectId(blank.id);
        setSelectedSceneId(blank.scenes[0].id);
      }
    }
    setSection(next);
    setMobileMenuOpen(false);
    window.scrollTo(0, 0);
  };

  const ensureActiveProject = (): Project => {
    if (activeProject) return activeProject;
    const blank = createEmptyProject('Untitled Video', settings, true);
    setProjects((prev) => [blank, ...prev]);
    setActiveProjectId(blank.id);
    setSelectedSceneId(blank.scenes[0].id);
    return blank;
  };

  const updateActiveProject = useCallback(
    (updater: (prev: Project) => Project) => {
      setProjects((prev) =>
        prev
          .map((p) => (p.id === activeProjectId ? { ...updater(p), updatedAt: Date.now() } : p))
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
    },
    [activeProjectId]
  );

  const handleStartBlank = (ratio: AspectRatio) => {
    const proj = createEmptyProject('Untitled Video', { ...settings, defaultAspectRatio: ratio }, true);
    setProjects((prev) => [proj, ...prev]);
    setActiveProjectId(proj.id);
    setSelectedSceneId(proj.scenes[0].id);
    setSection('editor');
  };

  const handleCreateGeneratedProject = (project: Project) => {
    setProjects((prev) => [project, ...prev]);
    setActiveProjectId(project.id);
    setSelectedSceneId(project.scenes[0]?.id || '');
    setSection('editor');
    notify(`Created ${project.scenes.length} scenes. Preview or edit anytime.`);
  };

  const handleOpenProject = (id: string) => {
    const found = projects.find((p) => p.id === id);
    if (!found) return;
    setActiveProjectId(id);
    setSelectedSceneId(found.scenes[0]?.id || '');
    setSection('editor');
  };

  const handleRenameProject = (id: string, title: string) => {
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, title, updatedAt: Date.now() } : p)));
    notify('Project renamed.');
  };

  const handleDuplicateProject = (id: string) => {
    const orig = projects.find((p) => p.id === id);
    if (!orig) return;
    const now = Date.now();
    const copy: Project = {
      ...orig,
      id: uid('proj'),
      title: `${orig.title} (Copy)`,
      scenes: orig.scenes.map((s) => ({ ...s, id: uid('sc') })),
      createdAt: now,
      updatedAt: now,
    };
    setProjects((prev) => [copy, ...prev]);
    notify('Project duplicated.');
  };

  const handleDeleteProject = (id: string) => {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activeProjectId === id) {
        setActiveProjectId(next[0]?.id || null);
      }
      return next;
    });
    notify('Project deleted.');
  };

  const handleImportProjectJson = (parsed: Project) => {
    const now = Date.now();
    const imported: Project = {
      ...createEmptyProject(parsed.title || 'Imported Project', settings, false),
      ...parsed,
      id: uid('proj'),
      scenes: parsed.scenes.length > 0 ? parsed.scenes.map((s) => ({ ...s, id: uid('sc') })) : [createEmptyScene(0, settings)],
      createdAt: now,
      updatedAt: now,
    };
    setProjects((prev) => [imported, ...prev]);
    setActiveProjectId(imported.id);
    setSelectedSceneId(imported.scenes[0].id);
    setSection('editor');
    notify(`Imported “${imported.title}”.`);
  };

  const handleAssignStockClip = (sceneId: string, clip: StockClip) => {
    const proj = ensureActiveProject();
    const targetId = sceneId && proj.scenes.some((s) => s.id === sceneId) ? sceneId : proj.scenes[0]?.id;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === proj.id
          ? {
              ...p,
              updatedAt: Date.now(),
              scenes: p.scenes.map((s) =>
                s.id === targetId
                  ? {
                      ...s,
                      mediaType: 'video',
                      mediaUrl: server.available ? clip.proxyUrl : clip.videoUrl,
                      mediaThumb: clip.thumbnail,
                      mediaTitle: clip.title,
                      mediaSource: clip.source,
                      mediaAttribution: `${clip.author} · ${clip.license}`,
                      motion: 'none',
                    }
                  : s
              ),
            }
          : p
      )
    );
    notify(`Added “${clip.title}” to scene.`);
    setSection('editor');
    if (targetId) setSelectedSceneId(targetId);
  };

  const handleUploadClipToScene = (
    sceneId: string,
    url: string,
    title: string,
    mediaType: 'video' | 'image',
    duration?: number,
    motion: ImageMotion = 'zoom-in'
  ) => {
    const proj = ensureActiveProject();
    const targetId = sceneId && proj.scenes.some((s) => s.id === sceneId) ? sceneId : proj.scenes[0]?.id;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === proj.id
          ? {
              ...p,
              updatedAt: Date.now(),
              scenes: p.scenes.map((s) =>
                s.id === targetId
                  ? {
                      ...s,
                      mediaType,
                      mediaUrl: url,
                      mediaThumb: undefined,
                      mediaTitle: title,
                      mediaSource: 'Uploaded file',
                      mediaAttribution: undefined,
                      motion: mediaType === 'image' ? motion : 'none',
                      ...(duration && duration >= 1.5 && duration <= 60 ? { duration: Math.round(duration * 10) / 10 } : {}),
                    }
                  : s
              ),
            }
          : p
      )
    );
    notify(`Added “${title}” to timeline.`);
    setSection('editor');
    if (targetId) setSelectedSceneId(targetId);
  };

  const handleApplySpeechToScene = (sceneId: string | 'all', voiceName: string, rate: number, pitch: number) => {
    if (!activeProject) return;
    updateActiveProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        sceneId === 'all' || s.id === sceneId ? { ...s, voiceName, voiceRate: rate, voicePitch: pitch } : s
      ),
    }));
    notify(sceneId === 'all' ? 'Applied voice settings to all scenes.' : 'Applied voice settings to scene.');
  };

  const handleAttachAudioToScene = (sceneId: string, audioUrl: string, label: string, duration: number) => {
    const proj = ensureActiveProject();
    const targetId = sceneId && proj.scenes.some((s) => s.id === sceneId) ? sceneId : proj.scenes[0]?.id;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === proj.id
          ? {
              ...p,
              updatedAt: Date.now(),
              scenes: p.scenes.map((s) =>
                s.id === targetId
                  ? {
                      ...s,
                      audioUrl,
                      audioLabel: label,
                      audioDuration: duration,
                      duration: duration > s.duration ? Math.min(120, Math.ceil((duration + 0.3) * 10) / 10) : s.duration,
                    }
                  : s
              ),
            }
          : p
      )
    );
    notify(`Attached “${label}” to scene.`);
  };

  const handleAssignCharacterToScene = (sceneId: string, characterId: string) => {
    const proj = ensureActiveProject();
    const targetId = sceneId && proj.scenes.some((s) => s.id === sceneId) ? sceneId : proj.scenes[0]?.id;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === proj.id
          ? {
              ...p,
              updatedAt: Date.now(),
              scenes: p.scenes.map((s) =>
                s.id === targetId
                  ? {
                      ...s,
                      character: {
                        characterId,
                        position: s.character?.position || 'right',
                        scale: s.character?.scale || 0.28,
                        animation: s.character?.animation || 'float',
                      },
                    }
                  : s
              ),
            }
          : p
      )
    );
    notify('Character added to scene.');
    setSection('editor');
    if (targetId) setSelectedSceneId(targetId);
  };

  const handleStartExport = async (engine: 'server' | 'browser') => {
    if (!activeProject) return;
    if (exportAbortRef.current) exportAbortRef.current.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;

    setExportState({ active: true, engine, status: 'processing', progress: 1, stage: 'Starting export...' });
    try {
      if (engine === 'server' && server.ffmpeg) {
        await exportViaServer(activeProject, allCharacters, setExportState, controller.signal);
      } else {
        await exportViaBrowser(activeProject, allCharacters, setExportState, controller.signal);
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setExportState({ active: false, engine, status: 'cancelled', progress: 0, stage: 'Export cancelled.' });
      } else {
        setExportState({
          active: false,
          engine,
          status: 'error',
          progress: 0,
          stage: 'Export failed',
          error: err instanceof Error ? err.message : 'An unexpected error occurred during export.',
        });
      }
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleCleanUnusedMedia = async () => {
    const refs = new Set<string>();
    for (const p of projects) {
      if (p.music.url?.startsWith('idb:')) refs.add(p.music.url);
      for (const s of p.scenes) {
        if (s.mediaUrl?.startsWith('idb:')) refs.add(s.mediaUrl);
        if (s.audioUrl?.startsWith('idb:')) refs.add(s.audioUrl);
      }
    }
    for (const c of customCharacters) {
      if (c.imageUrl?.startsWith('idb:')) refs.add(c.imageUrl);
    }
    for (const m of customMusic) {
      if (m.url?.startsWith('idb:')) refs.add(m.url);
    }
    for (const cl of motionClips) {
      if (cl.url?.startsWith('idb:')) refs.add(cl.url);
    }
    await clearUnusedBlobs(refs);
    notify('Unused browser media cache cleared.');
  };

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === section)?.label || 'Studio';

  return (
    <div className="flex min-h-screen bg-[#090B11] text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/65 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-[#1C2233] bg-[#0D1018] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between px-4 border-b border-[#1C2233]">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="text-left cursor-pointer"
            aria-label="LIMKO AI Home"
          >
            <LimkoLogo />
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-[#171D2E] hover:text-white lg:hidden cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-violet-500/15 text-violet-100'
                    : 'text-slate-400 hover:bg-[#151A28] hover:text-slate-100'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-violet-300' : 'text-slate-500'}`} />
                <span className="truncate">{label}</span>
                {id === 'projects' && projects.length > 0 && (
                  <span className="ml-auto font-mono text-[11px] tabular-nums text-slate-500">
                    {projects.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#1C2233] p-3 space-y-2">
          <PWAInstallButton variant="sidebar" />
          <p className="px-1 text-[11px] text-slate-500">
            Free local mode · Saved on device
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Top Bar (<= 56px, single row) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 sm:gap-4 border-b border-[#1C2233] bg-[#090B11]/95 px-3 sm:px-6 backdrop-blur">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-300 hover:bg-[#161B29] lg:hidden shrink-0 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            {section !== 'home' && (
              <button
                type="button"
                onClick={() => navigate('home')}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#242C42] bg-[#131826] px-2 sm:px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1B2235] whitespace-nowrap shrink-0 cursor-pointer"
                aria-label="Back to Home screen"
                title="Back to Home"
              >
                <Home className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Home</span>
              </button>
            )}
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="hidden md:inline text-slate-500 hover:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                LIMKO AI
              </button>
              <span className="hidden md:inline text-slate-600">/</span>
              <span className="truncate text-xs sm:text-sm font-medium text-slate-100">{currentNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            {section === 'editor' && activeProject ? (
              <button
                type="button"
                onClick={() => {
                  setExportState(INITIAL_EXPORT_STATE);
                  setExportOpen(true);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg limko-gradient px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Export</span>
                <span className="hidden sm:inline">Export MP4</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('script')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg limko-gradient px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">New Video</span>
                <span className="hidden sm:inline">New from Script</span>
              </button>
            )}
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 px-4 pt-6 sm:px-6 lg:px-8">
          {section === 'home' && (
            <HomeView
              projects={projects}
              server={server}
              onNavigate={navigate}
              onStartBlank={handleStartBlank}
              onOpenProject={handleOpenProject}
            />
          )}

          {section === 'script' && (
            <ScriptToVideoView
              settings={settings}
              voices={voices}
              musicLibrary={allMusic}
              server={server}
              onCreateGeneratedProject={handleCreateGeneratedProject}
              onError={notify}
            />
          )}

          {section === 'ai-video' && (
            <AiVideoView
              server={server}
              activeProject={activeProject}
              clips={motionClips}
              onSaveClip={(clip) => {
                setMotionClips((prev) => [clip, ...prev]);
                notify(`Rendered “${clip.title}” MP4 clip.`);
              }}
              onDeleteClip={(id) => setMotionClips((prev) => prev.filter((c) => c.id !== id))}
              onAttachClipToScene={(sceneId, url, title, duration, mediaType, motion) =>
                handleUploadClipToScene(sceneId, url, title, mediaType, duration, motion)
              }
              onNavigateStock={() => navigate('stock')}
            />
          )}

          {section === 'stock' && (
            <StockVideoView
              server={server}
              activeProject={activeProject}
              onAssignClip={handleAssignStockClip}
              onUploadClipToScene={(sid, url, title, type, dur) =>
                handleUploadClipToScene(sid, url, title, type, dur)
              }
              onNotify={notify}
            />
          )}

          {section === 'voice' && (
            <VoiceView
              voices={voices}
              settings={settings}
              activeProject={activeProject}
              server={server}
              onApplySpeechToScene={handleApplySpeechToScene}
              onAttachAudioToScene={handleAttachAudioToScene}
              onNotify={notify}
            />
          )}

          {section === 'characters' && (
            <CharactersView
              characters={allCharacters}
              activeProject={activeProject}
              onAddCharacter={(ch) => setCustomCharacters((prev) => [ch, ...prev])}
              onDeleteCharacter={(id) => setCustomCharacters((prev) => prev.filter((c) => c.id !== id))}
              onAssignCharacterToScene={handleAssignCharacterToScene}
              onNotify={notify}
            />
          )}

          {section === 'editor' && activeProject && (
            <EditorView
              project={activeProject}
              settings={settings}
              characters={allCharacters}
              musicLibrary={allMusic}
              voices={voices}
              server={server}
              selectedSceneId={selectedSceneId || activeProject.scenes[0]?.id || ''}
              onSelectScene={setSelectedSceneId}
              onUpdateProject={updateActiveProject}
              onAddMusicTrack={(t) => setCustomMusic((prev) => [t, ...prev])}
              onOpenExport={() => {
                setExportState(INITIAL_EXPORT_STATE);
                setExportOpen(true);
              }}
              onNotify={notify}
            />
          )}

          {section === 'projects' && (
            <ProjectsView
              projects={projects}
              activeProjectId={activeProjectId}
              onOpenProject={handleOpenProject}
              onRenameProject={handleRenameProject}
              onDuplicateProject={handleDuplicateProject}
              onDeleteProject={handleDeleteProject}
              onCreateNew={() => navigate('script')}
              onImportProjectJson={handleImportProjectJson}
              onNotify={notify}
            />
          )}

          {section === 'settings' && (
            <SettingsView
              settings={settings}
              voices={voices}
              server={server}
              onUpdateSettings={(next) => {
                setSettings(next);
              }}
              onCleanUnusedMedia={handleCleanUnusedMedia}
            />
          )}
        </main>
      </div>

      {/* Export Modal */}
      {activeProject && (
        <ExportModal
          open={exportOpen}
          project={activeProject}
          server={server}
          exportState={exportState}
          defaultEngine={settings.preferredExportEngine}
          onChangeQuality={(q: VideoQuality) =>
            updateActiveProject((prev) => ({ ...prev, quality: q }))
          }
          onStartExport={(engine) => void handleStartExport(engine)}
          onCancelExport={handleCancelExport}
          onGoHome={() => {
            setExportOpen(false);
            setExportState(INITIAL_EXPORT_STATE);
            navigate('home');
          }}
          onClose={() => setExportOpen(false)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-xl border border-[#2C3652] bg-[#141928] px-4 py-3 text-xs font-medium text-slate-100"
        >
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast('')}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <OfflineBanner />
    </div>
  );
}
