import { useEffect, useRef, useState } from 'react';
import {
  Music2,
  Pause,
  Play,
  Scissors,
  Search,
  Upload,
  Loader2,
  X,
} from 'lucide-react';
import { searchOnlineSongs } from '../lib/musicSearch';

function formatSec(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export default function MediaAudioStudio({
  mediaType = 'image',
  videoDuration = 0,
  videoStart = 0,
  videoEnd = 0,
  onVideoTrimChange,
  selectedAudio = null,
  onAudioChange,
  maxClipSeconds = 60,
}) {
  const audioPlayerRef = useRef(null);
  const localAudioInputRef = useRef(null);

  const [musicPickerOpen, setMusicPickerOpen] = useState(false);
  const [musicTab, setMusicTab] = useState('online'); // 'online' | 'local'
  const [songQuery, setSongQuery] = useState('');
  const [songResults, setSongResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);

  // Online Song Search
  useEffect(() => {
    if (!musicPickerOpen || musicTab !== 'online') return;
    const clean = songQuery.trim();
    if (!clean) {
      setSongResults([]);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const list = await searchOnlineSongs(clean);
        if (!cancelled) setSongResults(list);
      } catch {
        if (!cancelled) setSongResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [songQuery, musicPickerOpen, musicTab]);

  // Stop audio preview when selectedAudio changes or unmounts
  useEffect(() => {
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
    };
  }, []);

  const stopPreview = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
    }
    setIsPlayingPreview(false);
  };

  const toggleAudioPreview = () => {
    if (!selectedAudio?.previewUrl) return;
    if (isPlayingPreview) {
      stopPreview();
      return;
    }

    if (!audioPlayerRef.current) {
      audioPlayerRef.current = new Audio();
    }
    const aud = audioPlayerRef.current;
    aud.src = selectedAudio.previewUrl;
    const startAt = Number(selectedAudio.start) || 0;
    const endAt =
      Number(selectedAudio.end) || Number(selectedAudio.duration) || 30;

    aud.currentTime = startAt;
    aud.ontimeupdate = () => {
      if (aud.currentTime >= endAt) {
        aud.currentTime = startAt;
      }
    };
    aud.onended = () => setIsPlayingPreview(false);
    aud.play().catch(() => {});
    setIsPlayingPreview(true);
  };

  const handleSelectOnlineSong = (song) => {
    stopPreview();
    const dur = song.durationSec || 30;
    onAudioChange?.({
      title: song.title,
      artist: song.artist,
      cover: song.cover,
      previewUrl: song.previewUrl,
      duration: dur,
      start: 0,
      end: dur,
      localFile: null,
    });
    setMusicPickerOpen(false);
  };

  const handleLocalAudioFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopPreview();

    const objectUrl = URL.createObjectURL(file);
    const tempAudio = new Audio(objectUrl);
    tempAudio.onloadedmetadata = () => {
      const dur = Math.max(1, Math.floor(tempAudio.duration || 30));
      onAudioChange?.({
        title: file.name.replace(/\.[^/.]+$/, ''),
        artist: 'Device Audio',
        cover: '',
        previewUrl: objectUrl,
        duration: dur,
        start: 0,
        end: Math.min(dur, maxClipSeconds),
        localFile: file,
      });
      setMusicPickerOpen(false);
    };
  };

  const safeVideoDur = Math.max(1, Math.floor(videoDuration || 1));
  const safeVideoEnd =
    videoEnd > 0 ? videoEnd : Math.min(safeVideoDur, maxClipSeconds);

  return (
    <div className="space-y-3">
      {/* 1. Video Trim / Crop Controls */}
      {mediaType === 'video' && videoDuration > 1 && (
        <div className="p-3 rounded-xl border border-ig-borderLight dark:border-ig-borderDark bg-neutral-50 dark:bg-ig-elevated space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold flex items-center gap-1.5 text-ig-blue">
              <Scissors className="w-3.5 h-3.5" /> Crop / Trim Video
            </span>
            <span className="text-[11px] font-medium text-ig-mutedDark">
              {formatSec(videoStart)} – {formatSec(safeVideoEnd)} (
              {Math.max(1, Math.round(safeVideoEnd - videoStart))}s)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[11px]">
            <div>
              <label className="block text-ig-mutedDark mb-1">
                Start: {formatSec(videoStart)}
              </label>
              <input
                type="range"
                min={0}
                max={Math.max(0, safeVideoEnd - 1)}
                step={0.5}
                value={videoStart}
                onChange={(e) =>
                  onVideoTrimChange?.(Number(e.target.value), safeVideoEnd)
                }
                className="w-full accent-ig-blue cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-ig-mutedDark mb-1">
                End: {formatSec(safeVideoEnd)}
              </label>
              <input
                type="range"
                min={Math.min(safeVideoDur, videoStart + 1)}
                max={safeVideoDur}
                step={0.5}
                value={safeVideoEnd}
                onChange={(e) =>
                  onVideoTrimChange?.(videoStart, Number(e.target.value))
                }
                className="w-full accent-ig-blue cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {/* 2. Music Picker & Audio Crop Controls */}
      {selectedAudio ? (
        <div className="p-3 rounded-xl border border-ig-blue/35 bg-ig-blue/10 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {selectedAudio.cover ? (
                <img
                  src={selectedAudio.cover}
                  alt=""
                  className="w-9 h-9 rounded-lg object-cover shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-ig-blue text-white flex items-center justify-center shrink-0">
                  <Music2 className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0 text-xs">
                <p className="font-semibold truncate">{selectedAudio.title}</p>
                <p className="text-[11px] text-ig-mutedDark truncate">
                  {selectedAudio.artist}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleAudioPreview}
                className="p-1.5 rounded-full bg-ig-blue text-white"
                title="Preview cropped audio"
              >
                {isPlayingPreview ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopPreview();
                  onAudioChange?.(null);
                }}
                className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-ig-mutedDark hover:text-ig-red"
                title="Remove music"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Audio Crop / Trim Sliders */}
          {selectedAudio.duration > 1 && (
            <div className="pt-2 border-t border-ig-blue/20 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold flex items-center gap-1 text-ig-blue">
                  <Scissors className="w-3 h-3" /> Crop Audio Clip
                </span>
                <span className="text-ig-mutedDark">
                  {formatSec(selectedAudio.start)} –{' '}
                  {formatSec(selectedAudio.end)} (
                  {Math.max(
                    1,
                    Math.round(selectedAudio.end - selectedAudio.start)
                  )}
                  s)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div>
                  <label className="block text-ig-mutedDark">
                    Start: {formatSec(selectedAudio.start)}
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(
                      0,
                      (selectedAudio.end || selectedAudio.duration) - 1
                    )}
                    step={0.5}
                    value={selectedAudio.start || 0}
                    onChange={(e) => {
                      stopPreview();
                      onAudioChange?.({
                        ...selectedAudio,
                        start: Number(e.target.value),
                      });
                    }}
                    className="w-full accent-ig-blue cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-ig-mutedDark">
                    End:{' '}
                    {formatSec(selectedAudio.end || selectedAudio.duration)}
                  </label>
                  <input
                    type="range"
                    min={Math.min(
                      selectedAudio.duration,
                      (selectedAudio.start || 0) + 1
                    )}
                    max={selectedAudio.duration}
                    step={0.5}
                    value={selectedAudio.end || selectedAudio.duration}
                    onChange={(e) => {
                      stopPreview();
                      onAudioChange?.({
                        ...selectedAudio,
                        end: Number(e.target.value),
                      });
                    }}
                    className="w-full accent-ig-blue cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setMusicPickerOpen((o) => !o)}
          className="w-full py-2 px-3 rounded-xl border border-ig-borderLight dark:border-ig-borderDark hover:bg-neutral-50 dark:hover:bg-neutral-900 flex items-center justify-center gap-2 text-xs font-semibold transition-colors"
        >
          <Music2 className="w-4 h-4 text-ig-blue" />
          <span>Add Music (Online Search or Device MP3)</span>
        </button>
      )}

      {/* Music Picker Drawer */}
      {musicPickerOpen && !selectedAudio && (
        <div className="p-3 rounded-xl border border-ig-borderLight dark:border-ig-borderDark bg-neutral-50 dark:bg-ig-elevated space-y-2.5">
          <div className="flex gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setMusicTab('online')}
              className={`flex-1 py-1.5 rounded-lg font-semibold ${
                musicTab === 'online'
                  ? 'bg-ig-blue text-white'
                  : 'bg-white dark:bg-black text-ig-mutedDark'
              }`}
            >
              Online Songs
            </button>
            <button
              type="button"
              onClick={() => setMusicTab('local')}
              className={`flex-1 py-1.5 rounded-lg font-semibold ${
                musicTab === 'local'
                  ? 'bg-ig-blue text-white'
                  : 'bg-white dark:bg-black text-ig-mutedDark'
              }`}
            >
              Device Audio (MP3)
            </button>
          </div>

          {musicTab === 'online' ? (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ig-mutedDark absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search Bollywood, Hindi, Hollywood song..."
                  value={songQuery}
                  onChange={(e) => setSongQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-lg text-xs bg-white dark:bg-black border border-ig-borderLight dark:border-ig-borderDark focus:outline-none"
                />
              </div>

              <div className="max-h-40 overflow-y-auto space-y-1">
                {searching ? (
                  <div className="py-5 flex justify-center">
                    <Loader2 className="w-4 h-4 animate-spin text-ig-blue" />
                  </div>
                ) : (
                  songResults.map((song) => (
                    <button
                      key={song.id}
                      type="button"
                      onClick={() => handleSelectOnlineSong(song)}
                      className="w-full p-2 rounded-lg hover:bg-white dark:hover:bg-black flex items-center gap-2.5 text-left"
                    >
                      <img
                        src={song.cover}
                        alt=""
                        className="w-8 h-8 rounded-md object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1 text-xs">
                        <p className="font-semibold truncate">{song.title}</p>
                        <p className="text-[11px] text-ig-mutedDark truncate">
                          {song.artist}
                        </p>
                      </div>
                      <span className="text-[11px] font-semibold text-ig-blue">
                        Select
                      </span>
                    </button>
                  ))
                )}
              </div>
            </>
          ) : (
            <div className="py-4 text-center space-y-2">
              <button
                type="button"
                onClick={() => localAudioInputRef.current?.click()}
                className="px-4 py-2 rounded-lg bg-ig-blue text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" /> Choose MP3 / Audio File
              </button>
              <p className="text-[11px] text-ig-mutedDark">
                Select any audio file from your phone or laptop & crop it.
              </p>
              <input
                ref={localAudioInputRef}
                type="file"
                accept="audio/*"
                onChange={handleLocalAudioFile}
                className="hidden"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
