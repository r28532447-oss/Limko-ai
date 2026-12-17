import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Project } from '../types';
import { formatDurationShort, formatRelativeDate, totalProjectDuration } from '../lib/format';

interface ProjectsViewProps {
  projects: Project[];
  activeProjectId: string | null;
  onOpenProject: (id: string) => void;
  onRenameProject: (id: string, title: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onCreateNew: () => void;
  onImportProjectJson: (project: Project) => void;
  onNotify: (msg: string) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  activeProjectId,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onCreateNew,
  onImportProjectJson,
  onNotify,
}) => {
  const importRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = projects.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return p.title.toLowerCase().includes(q) || p.script.toLowerCase().includes(q);
  });

  const handleExportJson = (proj: Project) => {
    const blob = new Blob([JSON.stringify(proj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project'}.limko.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('Project JSON backup downloaded. Note: local uploaded media blobs stay inside this browser.');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Project;
      if (!parsed || typeof parsed.title !== 'string' || !Array.isArray(parsed.scenes)) {
        throw new Error('Invalid project file.');
      }
      onImportProjectJson(parsed);
    } catch {
      onNotify('Could not import file. Please select a valid .limko.json backup.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">My Projects</h1>
          <p className="mt-1 text-sm text-slate-400">
            Saved locally in your browser using localStorage and IndexedDB — completely free, no Firebase or cloud account required.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={importRef} type="file" accept="application/json,.json" onChange={(e) => void handleImport(e)} className="hidden" />
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Backup
          </button>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg limko-gradient px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Video
          </button>
        </div>
      </div>

      {projects.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter projects…"
            className="w-full rounded-lg border border-[#22293D] bg-[#111520] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500"
          />
        </div>
      )}

      {projects.length === 0 ? (
        <div className="rounded-xl border border-[#22293D] bg-[#111520] p-12 text-center space-y-4">
          <FolderOpen className="mx-auto w-8 h-8 text-slate-500" />
          <div>
            <p className="text-base font-semibold text-slate-200">No projects saved yet</p>
            <p className="mt-1 text-sm text-slate-400">
              Start from a Hindi or English script or open a blank editor. Your work auto-saves in this browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg limko-gradient px-4 py-2 text-sm font-semibold text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create First Video
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-[#22293D] bg-[#111520] p-10 text-center text-sm text-slate-400">
          No projects match “{search}”.
        </div>
      ) : (
        <div className="divide-y divide-[#1D2335] rounded-xl border border-[#22293D] bg-[#111520]">
          {filtered.map((proj) => {
            const isEditing = editingId === proj.id;
            const isConfirming = confirmDeleteId === proj.id;
            const isActive = proj.id === activeProjectId;
            return (
              <div
                key={proj.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (editTitle.trim()) onRenameProject(proj.id, editTitle.trim());
                        setEditingId(null);
                      }}
                      className="flex items-center gap-2 max-w-md"
                    >
                      <input
                        autoFocus
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        maxLength={80}
                        className="flex-1 rounded-lg border border-violet-500 bg-[#161B29] px-3 py-1.5 text-sm text-slate-100"
                      />
                      <button type="submit" className="rounded-md bg-violet-600 p-1.5 text-white cursor-pointer" aria-label="Save title">
                        <Check className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className="rounded-md bg-[#1D2436] p-1.5 text-slate-300 cursor-pointer" aria-label="Cancel rename">
                        <X className="w-4 h-4" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      className="text-left group cursor-pointer max-w-full"
                    >
                      <p className="truncate text-[15px] font-semibold text-slate-100 group-hover:text-violet-300 transition">
                        {proj.title}
                        {isActive && <span className="ml-2 text-xs font-normal text-violet-300">Open</span>}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                        {proj.aspectRatio} · {proj.quality} · {proj.scenes.length}{' '}
                        {proj.scenes.length === 1 ? 'scene' : 'scenes'} ·{' '}
                        {formatDurationShort(totalProjectDuration(proj))} ·{' '}
                        {proj.language === 'hi' ? 'Hindi' : 'English'} ·{' '}
                        Updated {formatRelativeDate(proj.updatedAt)}
                      </p>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {isConfirming ? (
                    <>
                      <span className="text-xs text-rose-300 mr-1">Delete?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteProject(proj.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-[#2A334D] bg-[#161B29] px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="rounded-lg border border-[#2A334D] bg-[#161B29] px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-violet-500/50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(proj.id);
                          setEditTitle(proj.title);
                        }}
                        className="rounded-lg p-2 text-slate-400 hover:bg-[#1A2032] hover:text-slate-100 cursor-pointer"
                        aria-label="Rename project"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(proj.id)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-[#1A2032] hover:text-slate-100 cursor-pointer"
                        aria-label="Duplicate project"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportJson(proj)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-[#1A2032] hover:text-slate-100 cursor-pointer"
                        aria-label="Download JSON backup"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(proj.id)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-[#1A2032] hover:text-rose-400 cursor-pointer"
                        aria-label="Delete project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
