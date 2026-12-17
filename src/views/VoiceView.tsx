import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Info,
  Mic,
  Play,
  Square,
  Upload,
  Volume2,
} from 'lucide-react';
import type { Project, ServerCapabilities, StudioSettings } from '../types';
import { VOICE_STYLE_PRESETS } from '../data/catalog';
import { isSpeechSupported, speakText, stopSpeech, type BrowserVoiceInfo } from '../lib/speech';
import { formatTime } from '../lib/format';
import { probeAudioDuration, saveBlob, uploadBlobToServer } from '../lib/storage';

interface VoiceViewProps {
  voices: BrowserVoiceInfo[];
  settings: StudioSettings;
  activeProject: Project | null;
  server: ServerCapabilities;
  onApplySpeechToScene: (sceneId: string | 'all', voiceName: string, rate: number, pitch: number) => void;
  onAttachAudioToScene: (sceneId: string, audioUrl: string, label: string, duration: number) => void;
  onNotify: (msg: string) => void;
}

export const VoiceView: React.FC<VoiceViewProps> = ({
  voices,
  settings,
  activeProject,
  server,
  onApplySpeechToScene,
  onAttachAudioToScene,
  onNotify,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const [langFilter, setLangFilter] = useState<'all' | 'en' | 'hi'>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'Female' | 'Male'>('all');
  const [selectedVoice, setSelectedVoice] = useState(settings.defaultVoiceName);
  const [rate, setRate] = useState(settings.defaultVoiceRate);
  const [pitch, setPitch] = useState(settings.defaultVoicePitch);
  const [sampleText, setSampleText] = useState(
    'Every great video begins with a clear story and a calm, engaging voice.'
  );
  const [speaking, setSpeaking] = useState(false);
  const [targetSceneId, setTargetSceneId] = useState(activeProject?.scenes[0]?.id || 'all');

  // Microphone recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string>('');
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [recordSceneId, setRecordSceneId] = useState(activeProject?.scenes[0]?.id || '');
  const [converting, setConverting] = useState(false);
  const [micError, setMicError] = useState('');

  useEffect(() => {
    if (activeProject && activeProject.scenes.length > 0 && !activeProject.scenes.some((s) => s.id === recordSceneId)) {
      setRecordSceneId(activeProject.scenes[0].id);
    }
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      stopSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProject]);

  const filteredVoices = voices.filter((v) => {
    if (langFilter === 'hi' && !v.isHindi) return false;
    if (langFilter === 'en' && !v.isEnglish) return false;
    if (genderFilter !== 'all' && v.genderHint !== genderFilter) return false;
    return true;
  });

  const handleSpeak = () => {
    if (speaking) {
      stopSpeech();
      setSpeaking(false);
      return;
    }
    const isHi = /[\u0900-\u097F]/.test(sampleText) || langFilter === 'hi';
    speakText({
      text: sampleText,
      language: isHi ? 'hi' : 'en',
      voiceName: selectedVoice,
      rate,
      pitch,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: (msg) => {
        setSpeaking(false);
        onNotify(msg);
      },
    });
  };

  const startRecording = async () => {
    setMicError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: mime || 'audio/webm' });
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        setRecordedBlob(blob);
        setRecordedUrl(URL.createObjectURL(blob));
        const dur = await probeAudioDuration(blob);
        setRecordedDuration(dur || recordSec || 2);
      };
      recorderRef.current = rec;
      rec.start(200);
      setRecordSec(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      setMicError('Microphone permission was denied. Allow mic access or upload an MP3/WAV recording instead.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    recorderRef.current?.stop();
    setRecording(false);
  };

  const handleSaveRecordingToScene = async () => {
    if (!recordedBlob) return;
    if (!activeProject || activeProject.scenes.length === 0) {
      onNotify('Open or create a project first to attach a voice recording.');
      return;
    }
    const idbUrl = await saveBlob(recordedBlob);
    const sid = recordSceneId || activeProject.scenes[0].id;
    onAttachAudioToScene(sid, idbUrl, 'Recorded voiceover', recordedDuration || 3);
  };

  const handleDownloadRecording = async (format: 'mp3' | 'wav') => {
    if (!recordedBlob) return;
    if (!server.ffmpeg) {
      const a = document.createElement('a');
      a.href = recordedUrl;
      a.download = `limko-voice.${recordedBlob.type.includes('mp4') ? 'm4a' : 'webm'}`;
      a.click();
      return;
    }
    setConverting(true);
    try {
      const upUrl = await uploadBlobToServer(recordedBlob, 'recording.webm');
      const res = await fetch('/api/audio/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioUrl: upUrl, format, speed: 1 }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || 'Conversion failed.');
      const a = document.createElement('a');
      a.href = data.url;
      a.download = `limko-voice.${format}`;
      a.click();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Audio export failed.');
    } finally {
      setConverting(false);
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!file.type.startsWith('audio/')) {
      onNotify('Please select an MP3, WAV, M4A, OGG, or WebM audio file.');
      return;
    }
    const idbUrl = await saveBlob(file);
    const dur = await probeAudioDuration(file);
    const sid = recordSceneId || activeProject?.scenes[0]?.id || '';
    onAttachAudioToScene(sid, idbUrl, file.name.replace(/\.[^.]+$/, ''), dur || 5);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">Voice & Narration</h1>
        <p className="mt-1 text-sm text-slate-400">
          Preview Hindi and English voices with your device’s free SpeechSynthesis API, or record and upload MP3/WAV voiceovers to embed directly into your exported MP4.
        </p>
      </div>

      {/* Honest browser limitation note */}
      <div className="flex items-start gap-3 rounded-xl border border-[#2A3147] bg-[#111520] p-4 text-xs leading-relaxed text-slate-300">
        <Info className="w-4 h-4 text-blue-300 mt-0.5 shrink-0" />
        <span>
          <strong className="text-slate-100 font-medium">How free voice export works:</strong> Browser SpeechSynthesis speaks every scene live during preview at zero cost. Because web browsers do not allow saving SpeechSynthesis speech directly into audio files, use the <strong className="text-slate-100 font-medium">Record Voiceover</strong> button or <strong className="text-slate-100 font-medium">Upload Audio</strong> below whenever you want spoken audio inside the downloaded MP4.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Browser SpeechSynthesis */}
        <section className="lg:col-span-7 space-y-5 rounded-xl border border-[#22293D] bg-[#111520] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-100">Browser SpeechSynthesis</h2>
            <span className="text-xs text-slate-400 tabular-nums">
              {voices.length} device {voices.length === 1 ? 'voice' : 'voices'} available
            </span>
          </div>

          {!isSpeechSupported() ? (
            <p className="text-sm text-amber-300">
              SpeechSynthesis is not available in this browser. Use Microphone Recording or Upload Audio instead.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-[#0D1018] p-1 border border-[#20273A]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'en', label: 'English' },
                      { id: 'hi', label: 'Hindi' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setLangFilter(opt.id);
                        if (opt.id === 'hi') {
                          setSampleText('नमस्ते, यह लिम्को एआई की मुफ़्त आवाज़ का प्रीव्यू है।');
                        } else if (opt.id === 'en') {
                          setSampleText('Every great video begins with a clear story and a calm, engaging voice.');
                        }
                      }}
                      className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                        langFilter === opt.id ? 'bg-[#1D2438] text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-[#0D1018] p-1 border border-[#20273A]">
                  {(['all', 'Female', 'Male'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGenderFilter(g)}
                      className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                        genderFilter === g ? 'bg-[#1D2438] text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {g === 'all' ? 'Any' : g}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="v-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Select voice
                </label>
                <select
                  id="v-select"
                  value={selectedVoice}
                  onChange={(e) => setSelectedVoice(e.target.value)}
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2.5 text-sm text-slate-100"
                >
                  <option value="">Auto-select best device voice</option>
                  {filteredVoices.map((v) => (
                    <option key={v.voiceURI} value={v.name}>
                      {v.name} · {v.lang} · {v.genderHint}
                    </option>
                  ))}
                </select>
                {filteredVoices.length === 0 && (
                  <p className="mt-1 text-xs text-slate-400">
                    No voices matched this filter on your device. Try switching language or gender to “Any” (install Hindi speech pack in Android/OS settings for extra Hindi voices).
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">Delivery presets (speed & pitch)</span>
                <div className="flex flex-wrap gap-1.5">
                  {VOICE_STYLE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setRate(p.rate);
                        setPitch(p.pitch);
                      }}
                      className="rounded-md border border-[#242C42] bg-[#161B29] px-2.5 py-1 text-xs text-slate-300 hover:border-violet-500/40 hover:text-white cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs text-slate-300 mb-1">
                    <label htmlFor="v-rate">Speed</label>
                    <span className="font-mono tabular-nums text-slate-400">{rate.toFixed(2)}×</span>
                  </div>
                  <input
                    id="v-rate"
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.05}
                    value={rate}
                    onChange={(e) => setRate(Number(e.target.value))}
                    className="w-full accent-violet-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-slate-300 mb-1">
                    <label htmlFor="v-pitch">Pitch</label>
                    <span className="font-mono tabular-nums text-slate-400">{pitch.toFixed(2)}</span>
                  </div>
                  <input
                    id="v-pitch"
                    type="range"
                    min={0.6}
                    max={1.5}
                    step={0.05}
                    value={pitch}
                    onChange={(e) => setPitch(Number(e.target.value))}
                    className="w-full accent-violet-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="v-text" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Test narration text
                </label>
                <textarea
                  id="v-text"
                  rows={3}
                  value={sampleText}
                  onChange={(e) => setSampleText(e.target.value)}
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] p-3 text-sm text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSpeak}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg limko-gradient px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {speaking ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {speaking ? 'Stop Preview' : 'Preview Voice'}
                </button>

                {activeProject && activeProject.scenes.length > 0 && (
                  <>
                    <select
                      value={targetSceneId}
                      onChange={(e) => setTargetSceneId(e.target.value)}
                      className="rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
                    >
                      <option value="all">All scenes</option>
                      {activeProject.scenes.map((sc, i) => (
                        <option key={sc.id} value={sc.id}>
                          Scene {i + 1}: {sc.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onApplySpeechToScene(targetSceneId, selectedVoice, rate, pitch)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Apply to Project
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </section>

        {/* Right: Record or Upload Exportable Voiceover */}
        <section className="lg:col-span-5 space-y-5 rounded-xl border border-[#22293D] bg-[#111520] p-6">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Record or upload voiceover</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Saved locally in IndexedDB and included inside exported MP4 videos.
            </p>
          </div>

          {activeProject && activeProject.scenes.length > 0 && (
            <div>
              <label htmlFor="rec-scene" className="block text-xs font-medium text-slate-300 mb-1.5">
                Target scene
              </label>
              <select
                id="rec-scene"
                value={recordSceneId}
                onChange={(e) => setRecordSceneId(e.target.value)}
                className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
              >
                {activeProject.scenes.map((sc, i) => (
                  <option key={sc.id} value={sc.id}>
                    Scene {i + 1}: {sc.title}
                  </option>
                ))}
              </select>
              {activeProject.scenes.find((s) => s.id === recordSceneId)?.narration && (
                <p className="mt-2 rounded-lg bg-[#0D1018] p-3 text-xs leading-relaxed text-slate-300">
                  “{activeProject.scenes.find((s) => s.id === recordSceneId)?.narration}”
                </p>
              )}
            </div>
          )}

          {micError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{micError}</span>
            </div>
          )}

          <div className="flex items-center gap-3">
            {recording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="flex flex-1 min-h-[44px] items-center justify-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                <Square className="w-4 h-4" />
                Stop · <span className="font-mono tabular-nums">{formatTime(recordSec)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startRecording()}
                className="flex flex-1 min-h-[44px] items-center justify-center gap-2 rounded-lg limko-gradient px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                Record Microphone
              </button>
            )}
          </div>

          {recordedUrl && (
            <div className="space-y-3 border-t border-[#1F2638] pt-4">
              <p className="text-xs font-medium text-slate-200">
                Latest recording · <span className="font-mono tabular-nums text-slate-400">{recordedDuration.toFixed(1)}s</span>
              </p>
              <audio src={recordedUrl} controls className="w-full h-9" />
              <div className="flex flex-wrap gap-2">
                {activeProject && activeProject.scenes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleSaveRecordingToScene()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-violet-500/50 bg-violet-500/15 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Attach to Scene
                  </button>
                )}
                <button
                  type="button"
                  disabled={converting}
                  onClick={() => void handleDownloadRecording('mp3')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {server.ffmpeg ? 'MP3' : 'Download'}
                </button>
                {server.ffmpeg && (
                  <button
                    type="button"
                    disabled={converting}
                    onClick={() => void handleDownloadRecording('wav')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    WAV
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="border-t border-[#1F2638] pt-4">
            <input
              ref={fileRef}
              type="file"
              accept="audio/*"
              onChange={(e) => void handleUploadAudio(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-lg border border-dashed border-[#303B59] bg-[#0D1018] px-4 py-2.5 text-xs font-medium text-slate-200 hover:border-violet-500/50 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-slate-400" />
              Upload personal MP3 / WAV / M4A file
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
