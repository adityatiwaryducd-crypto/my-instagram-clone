import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Film,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Music2,
  Pause,
  Play,
  Scissors,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';

const FILTERS = [
  { name: 'Normal', css: 'none' },
  { name: 'Clarendon', css: 'contrast(1.2) saturate(1.35)' },
  { name: 'Gingham', css: 'brightness(1.05) hue-rotate(-10deg) sepia(0.15)' },
  { name: 'Moon', css: 'grayscale(1) contrast(1.15) brightness(1.05)' },
  { name: 'Lark', css: 'contrast(0.95) brightness(1.1) saturate(1.15)' },
  { name: 'Warm', css: 'sepia(0.3) saturate(1.4) contrast(1.05)' },
];

const PHOTO_DURATION_PRESETS = [5, 10, 15, 30, 45, 60];

const CURATED_TRACKS = [
  {
    id: 'curated-1',
    title: 'Kesariya (Lofi Flip)',
    artist: 'Arijit Singh • Bollywood',
    query: 'Kesariya Arijit Singh',
  },
  {
    id: 'curated-2',
    title: 'Apna Bana Le',
    artist: 'Arijit Singh • Bhediya',
    query: 'Apna Bana Le Arijit Singh',
  },
  {
    id: 'curated-3',
    title: 'Starboy',
    artist: 'The Weeknd',
    query: 'Starboy The Weeknd',
  },
  {
    id: 'curated-4',
    title: 'Midnight City',
    artist: 'M83 • Synthwave',
    query: 'Midnight City M83',
  },
  {
    id: 'curated-5',
    title: 'Chaleya',
    artist: 'Arijit Singh • Jawan',
    query: 'Chaleya Jawan',
  },
];

function formatSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export default function CreatePostModal({ isOpen, onClose, onPostCreated }) {
  const { user, profile } = useAuth();
  const galleryInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const previewVideoRef = useRef(null);
  const audioRef = useRef(null);

  const [mode, setMode] = useState('post'); // 'post' | 'reel' | 'story'
  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [selectedFilter, setSelectedFilter] = useState(FILTERS[0]);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Fixed Photo Duration state (when a photo is posted/storied with music)
  const [photoDuration, setPhotoDuration] = useState(15);

  // Video Duration & Range State
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoStart, setVideoStart] = useState(0);
  const [videoEnd, setVideoEnd] = useState(0);

  // Music Search & Clip Picker State
  const [musicQuery, setMusicQuery] = useState('');
  const [tracks, setTracks] = useState([]);
  const [searchingMusic, setSearchingMusic] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [playingTrackId, setPlayingTrackId] = useState(null);
  const [trackMaxDuration, setTrackMaxDuration] = useState(30);
  const [audioStart, setAudioStart] = useState(0);
  const [audioDuration, setAudioDuration] = useState(30);

  const searchTracks = async (term) => {
    setSearchingMusic(true);
    try {
      const q = encodeURIComponent(term.trim() || 'bollywood hits');
      const res = await fetch(
        `https://itunes.apple.com/search?term=${q}&media=music&entity=song&limit=10`
      );
      const json = await res.json();
      const mapped = (json.results || [])
        .filter((r) => r.previewUrl)
        .map((r) => ({
          id: String(r.trackId),
          title: r.trackName,
          artist: r.artistName,
          previewUrl: r.previewUrl,
          cover: r.artworkUrl100,
        }));
      setTracks(mapped);
    } catch {
      toast.error('Could not search songs right now.');
    } finally {
      setSearchingMusic(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    searchTracks('trending bollywood');
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      setPlayingTrackId(null);
    };
  }, [isOpen]);

  const handleSelectTrack = (track) => {
    if (!audioRef.current) audioRef.current = new Audio();
    const audio = audioRef.current;

    if (playingTrackId === track.id) {
      audio.pause();
      setPlayingTrackId(null);
      return;
    }

    audio.src = track.previewUrl;
    audio.onloadedmetadata = () => {
      const actualLen = Math.max(15, Math.floor(audio.duration || 30));
      setTrackMaxDuration(actualLen);
      setAudioDuration(Math.min(30, actualLen));
    };
    audio.currentTime = 0;
    audio.ontimeupdate = () => {
      if (audio.currentTime >= audioStart + audioDuration) {
        audio.currentTime = audioStart;
      }
    };
    audio.play().catch(() => {});

    setSelectedTrack(track);
    setPlayingTrackId(track.id);
    setAudioStart(0);
  };

  const handleAudioStartChange = (newStart) => {
    const startVal = Number(newStart);
    setAudioStart(startVal);
    if (audioRef.current && selectedTrack) {
      audioRef.current.currentTime = startVal;
      if (audioRef.current.paused) {
        audioRef.current.play().catch(() => {});
        setPlayingTrackId(selectedTrack.id);
      }
    }
  };

  const handleAudioLengthChange = (newLen) => {
    const lenVal = Number(newLen);
    setAudioDuration(lenVal);
    if (audioStart + lenVal > trackMaxDuration) {
      setAudioStart(Math.max(0, trackMaxDuration - lenVal));
    }
  };

  const handleFilesSelected = (e) => {
    const chosen = Array.from(e.target.files || []);
    e.target.value = '';
    if (!chosen.length) return;

    const validFiles = mode === 'post' ? chosen.slice(0, 6) : [chosen[0]];
    const mapped = validFiles.map((file) => ({
      file,
      url: URL.createObjectURL(file),
      type: file.type.startsWith('video/') ? 'video' : 'image',
    }));

    previews.forEach((p) => URL.revokeObjectURL(p.url));
    setFiles(validFiles);
    setPreviews(mapped);
    setPhotoDuration(15);
    setVideoDuration(0);
    setVideoStart(0);
    setVideoEnd(0);
  };

  const handleVideoMetadata = (e) => {
    const rawDur = Math.max(1, Math.floor(e.currentTarget.duration || 1));
    setVideoDuration(rawDur);
    setVideoStart(0);
    setVideoEnd(rawDur);
  };

  const handleVideoTimeUpdate = (e) => {
    if (videoEnd > 0 && e.currentTarget.currentTime >= videoEnd) {
      e.currentTarget.currentTime = videoStart;
    }
  };

  const resetAndClose = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    previews.forEach((p) => URL.revokeObjectURL(p.url));
    setFiles([]);
    setPreviews([]);
    setCaption('');
    setLocation('');
    setSelectedFilter(FILTERS[0]);
    setSelectedTrack(null);
    setPlayingTrackId(null);
    setAudioStart(0);
    setPhotoDuration(15);
    setVideoDuration(0);
    setVideoStart(0);
    setVideoEnd(0);
    onClose();
  };

  const handlePublish = async () => {
    if (!files.length || !user || submitting) return;
    setSubmitting(true);

    try {
      const uploadedUrls = [];
      const uploadedTypes = [];

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const isVideo = file.type.startsWith('video/');
        const bucket = mode === 'reel' ? 'reels' : mode === 'story' ? 'stories' : 'posts';
        const { publicUrl } = await uploadMediaToBucket(bucket, user.id, file);
        uploadedUrls.push(publicUrl);
        uploadedTypes.push(isVideo ? 'video' : 'image');
      }

      const songPayload = selectedTrack
        ? {
            song_title: selectedTrack.title,
            song_artist: selectedTrack.artist,
            song_url: selectedTrack.previewUrl,
            song_cover: selectedTrack.cover || null,
            audio_start: audioStart,
            audio_end: Math.min(trackMaxDuration, audioStart + audioDuration),
          }
        : {
            song_title: null,
            song_artist: null,
            song_url: null,
            song_cover: null,
            audio_start: 0,
            audio_end: 30,
          };

      const isVideoFirst = uploadedTypes[0] === 'video';
      const mediaDurationPayload = isVideoFirst
        ? { video_start: videoStart, video_end: videoEnd }
        : { video_start: 0, video_end: photoDuration };

      if (mode === 'story') {
        let { error } = await supabase.from('stories').insert({
          user_id: user.id,
          media_url: uploadedUrls[0],
          media_type: uploadedTypes[0],
          ...songPayload,
          ...mediaDurationPayload,
        });
        if (error) {
          const fallback = await supabase.from('stories').insert({
            user_id: user.id,
            media_url: uploadedUrls[0],
            media_type: uploadedTypes[0],
          });
          error = fallback.error;
        }
        if (error) throw error;
        toast.success('Added to your story!');
        resetAndClose();
        return;
      }

      if (mode === 'reel') {
        if (uploadedTypes[0] !== 'video') {
          toast.error('Please select or record a video for Reels.');
          setSubmitting(false);
          return;
        }
        const audioLabel = selectedTrack
          ? `${selectedTrack.title} • ${selectedTrack.artist}`
          : `Original audio • ${profile?.username || 'creator'}`;

        let { error } = await supabase.from('reels').insert({
          user_id: user.id,
          video_url: uploadedUrls[0],
          caption: caption.trim(),
          audio_name: audioLabel,
          ...songPayload,
          ...mediaDurationPayload,
        });
        if (error) {
          const fallback = await supabase.from('reels').insert({
            user_id: user.id,
            video_url: uploadedUrls[0],
            caption: caption.trim(),
            audio_name: audioLabel,
          });
          error = fallback.error;
        }
        if (error) throw error;
        toast.success('Reel published!');
        resetAndClose();
        return;
      }

      let { data, error } = await supabase
        .from('posts')
        .insert({
          user_id: user.id,
          caption: caption.trim(),
          location: location.trim(),
          media_urls: uploadedUrls,
          media_types: uploadedTypes,
          ...songPayload,
          ...mediaDurationPayload,
        })
        .select(
          `
          id,
          user_id,
          caption,
          location,
          media_urls,
          media_types,
          song_title,
          song_artist,
          song_url,
          song_cover,
          audio_start,
          audio_end,
          video_start,
          video_end,
          created_at,
          profiles:user_id (id, username, full_name, avatar_url)
        `
        )
        .single();

      if (error) {
        const fallback = await supabase
          .from('posts')
          .insert({
            user_id: user.id,
            caption: caption.trim(),
            location: location.trim(),
            media_urls: uploadedUrls,
            media_types: uploadedTypes,
          })
          .select(
            `
            id,
            user_id,
            caption,
            location,
            media_urls,
            media_types,
            created_at,
            profiles:user_id (id, username, full_name, avatar_url)
          `
          )
          .single();
        data = fallback.data;
        error = fallback.error;
      }

      if (error) throw error;

      toast.success('Post shared!');
      onPostCreated?.({ ...data, likes: [], saved_posts: [], comments: [{ count: 0 }] });
      resetAndClose();
    } catch (err) {
      toast.error(err.message || 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const firstPreview = previews[0];
  const maxAudioStart = Math.max(0, trackMaxDuration - audioDuration);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-[#11131b] rounded-3xl border border-ig-borderLight dark:border-white/15 overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="h-12 px-4 border-b border-ig-borderLight dark:border-white/10 flex items-center justify-between shrink-0">
          <button type="button" onClick={resetAndClose} className="ig-tap p-1">
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-1 bg-neutral-100 dark:bg-white/5 p-1 rounded-full text-xs font-semibold">
            {['post', 'reel', 'story'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  setFiles([]);
                  setPreviews([]);
                }}
                className={`px-3 py-1 rounded-full capitalize transition-colors ${
                  mode === tab
                    ? 'bg-ig-blue text-white shadow-xs'
                    : 'text-ig-mutedDark hover:text-black dark:hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!files.length || submitting}
            onClick={handlePublish}
            className="text-sm font-bold text-ig-blue disabled:opacity-40"
          >
            {submitting ? 'Sharing...' : 'Share'}
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 space-y-4">
          <input
            ref={galleryInputRef}
            type="file"
            accept={mode === 'reel' ? 'video/*' : 'image/*,video/*'}
            multiple={mode === 'post'}
            onChange={handleFilesSelected}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept={mode === 'reel' ? 'video/*' : 'image/*,video/*'}
            capture="environment"
            onChange={handleFilesSelected}
            className="hidden"
          />

          {!firstPreview ? (
            <div className="py-12 px-4 border-2 border-dashed border-ig-borderLight dark:border-white/15 rounded-2xl flex flex-col items-center text-center gap-4">
              <div className="w-16 h-16 rounded-full bg-ig-blue/15 text-ig-blue flex items-center justify-center">
                {mode === 'reel' ? <Film className="w-8 h-8" /> : <ImageIcon className="w-8 h-8" />}
              </div>
              <div>
                <p className="text-base font-semibold">
                  {mode === 'reel'
                    ? 'Record or choose a video for Reel'
                    : mode === 'story'
                    ? 'Capture or pick a photo/video for Story'
                    : 'Capture or choose photos/videos'}
                </p>
                <p className="text-xs text-ig-mutedDark mt-1">
                  Set fixed play time for photos • Attach music with auto-repeat
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="ig-primary-btn px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"
                >
                  <Camera className="w-4 h-4" /> Open Camera
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="ig-tap px-5 py-2.5 rounded-xl text-xs font-semibold bg-neutral-100 dark:bg-white/10 hover:bg-neutral-200 dark:hover:bg-white/15 flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" /> Choose from Gallery
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Left: Live Media Preview + Photo Fixed Duration OR Video Range */}
              <div className="space-y-3">
                <div className="aspect-square bg-black rounded-2xl overflow-hidden flex items-center justify-center relative">
                  {firstPreview.type === 'video' ? (
                    <video
                      ref={previewVideoRef}
                      src={firstPreview.url}
                      controls
                      autoPlay
                      loop
                      muted={Boolean(selectedTrack)}
                      onLoadedMetadata={handleVideoMetadata}
                      onTimeUpdate={handleVideoTimeUpdate}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <img
                      src={firstPreview.url}
                      alt="Preview"
                      style={{ filter: selectedFilter.css }}
                      className="w-full h-full object-contain"
                    />
                  )}
                  {previews.length > 1 && (
                    <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/70 text-white text-xs font-medium">
                      +{previews.length - 1} more
                    </span>
                  )}
                </div>

                {/* Fixed Duration Picker when uploading a Photo (so it never loops infinitely) */}
                {firstPreview.type === 'image' && (mode === 'story' || selectedTrack) && (
                  <div className="p-3 rounded-2xl bg-neutral-100 dark:bg-white/5 border border-ig-borderLight dark:border-white/10 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="flex items-center gap-1.5 text-ig-blue">
                        <Clock className="w-3.5 h-3.5" /> Photo Play Duration
                      </span>
                      <span>{photoDuration}s (Stops at {photoDuration}s)</span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {PHOTO_DURATION_PRESETS.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setPhotoDuration(sec)}
                          className={`px-2.5 py-1 rounded-xl font-semibold transition-colors ${
                            photoDuration === sec
                              ? 'bg-ig-blue text-white'
                              : 'bg-white dark:bg-white/10 hover:bg-ig-blue/20'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>

                    <input
                      type="range"
                      min={5}
                      max={60}
                      step={1}
                      value={photoDuration}
                      onChange={(e) => setPhotoDuration(Number(e.target.value))}
                      className="w-full accent-ig-blue"
                    />
                  </div>
                )}

                {firstPreview.type === 'video' && videoDuration > 1 && (
                  <div className="p-3 rounded-2xl bg-neutral-100 dark:bg-white/5 border border-ig-borderLight dark:border-white/10 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="flex items-center gap-1.5 text-ig-blue">
                        <Scissors className="w-3.5 h-3.5" /> Video Range ({formatSec(videoDuration)})
                      </span>
                      <span>
                        {formatSec(videoStart)} – {formatSec(videoEnd)} ({videoEnd - videoStart}s)
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <label className="flex items-center justify-between text-[11px] text-ig-mutedDark">
                        <span>Start at</span>
                        <span>{formatSec(videoStart)}</span>
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, videoDuration - 1)}
                        value={videoStart}
                        onChange={(e) => {
                          const s = Number(e.target.value);
                          setVideoStart(s);
                          if (videoEnd <= s) {
                            setVideoEnd(videoDuration);
                          }
                          if (previewVideoRef.current) previewVideoRef.current.currentTime = s;
                        }}
                        className="w-full accent-ig-blue"
                      />

                      <label className="flex items-center justify-between text-[11px] text-ig-mutedDark">
                        <span>End at</span>
                        <span>{formatSec(videoEnd)}</span>
                      </label>
                      <input
                        type="range"
                        min={videoStart + 1}
                        max={videoDuration}
                        value={videoEnd}
                        onChange={(e) => setVideoEnd(Number(e.target.value))}
                        className="w-full accent-ig-blue"
                      />
                    </div>
                  </div>
                )}

                {firstPreview.type === 'image' && (
                  <div>
                    <p className="text-xs font-semibold text-ig-mutedDark mb-2 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> Filters
                    </p>
                    <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                      {FILTERS.map((f) => (
                        <button
                          key={f.name}
                          type="button"
                          onClick={() => setSelectedFilter(f)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 border ${
                            selectedFilter.name === f.name
                              ? 'border-ig-blue bg-ig-blue/15 text-ig-blue'
                              : 'border-ig-borderLight dark:border-white/10'
                          }`}
                        >
                          {f.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Caption + Online Song Search + Clip Slider */}
              <div className="space-y-3">
                {mode !== 'story' && (
                  <>
                    <textarea
                      rows={2}
                      placeholder="Write a caption..."
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      className="w-full p-3 rounded-xl text-sm bg-neutral-100 dark:bg-white/5 border border-ig-borderLight dark:border-white/10 focus:outline-none focus:border-ig-blue resize-none"
                    />

                    {mode === 'post' && (
                      <div className="relative">
                        <MapPin className="w-4 h-4 text-ig-mutedDark absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Add location"
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-neutral-100 dark:bg-white/5 border border-ig-borderLight dark:border-white/10 focus:outline-none focus:border-ig-blue"
                        />
                      </div>
                    )}
                  </>
                )}

                {/* Add Music & Clip Cutter */}
                <div className="p-3 rounded-2xl bg-neutral-100 dark:bg-white/5 border border-ig-borderLight dark:border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold flex items-center gap-1.5">
                      <Music2 className="w-3.5 h-3.5 text-ig-blue" /> Add Song & Clip
                    </span>
                    {selectedTrack && (
                      <button
                        type="button"
                        onClick={() => {
                          if (audioRef.current) audioRef.current.pause();
                          setSelectedTrack(null);
                          setPlayingTrackId(null);
                        }}
                        className="text-[11px] text-ig-red font-semibold"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-ig-mutedDark absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search any song online..."
                        value={musicQuery}
                        onChange={(e) => setMusicQuery(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && searchTracks(musicQuery)}
                        className="w-full pl-8 pr-2 py-1.5 rounded-xl text-xs bg-white dark:bg-[#0d0f17] border border-ig-borderLight dark:border-white/10 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => searchTracks(musicQuery)}
                      className="ig-primary-btn px-3 py-1.5 rounded-xl text-xs font-semibold"
                    >
                      Search
                    </button>
                  </div>

                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                    {CURATED_TRACKS.map((ct) => (
                      <button
                        key={ct.id}
                        type="button"
                        onClick={() => {
                          setMusicQuery(ct.query);
                          searchTracks(ct.query);
                        }}
                        className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-white dark:bg-white/10 shrink-0 hover:bg-ig-blue/20"
                      >
                        {ct.title}
                      </button>
                    ))}
                  </div>

                  {selectedTrack && (
                    <div className="p-2.5 rounded-xl bg-ig-blue/10 border border-ig-blue/30 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-ig-blue truncate">
                          ♪ {selectedTrack.title}
                        </p>
                        <span className="text-[11px] font-bold shrink-0">
                          {formatSec(audioStart)} – {formatSec(Math.min(trackMaxDuration, audioStart + audioDuration))} ({audioDuration}s)
                        </span>
                      </div>

                      {maxAudioStart > 0 && (
                        <div>
                          <div className="flex justify-between text-[10px] text-ig-mutedDark mb-0.5">
                            <span>Slide to pick song part</span>
                            <span>Starts at {formatSec(audioStart)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={maxAudioStart}
                            value={audioStart}
                            onChange={(e) => handleAudioStartChange(e.target.value)}
                            className="w-full accent-ig-blue"
                          />
                        </div>
                      )}

                      <div>
                        <div className="flex justify-between text-[10px] text-ig-mutedDark mb-0.5">
                          <span>Song Clip Length (auto-repeats if media is longer)</span>
                          <span>{audioDuration}s</span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={Math.min(30, trackMaxDuration)}
                          value={audioDuration}
                          onChange={(e) => handleAudioLengthChange(e.target.value)}
                          className="w-full accent-ig-blue"
                        />
                      </div>
                    </div>
                  )}

                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {searchingMusic ? (
                      <div className="py-4 flex justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-ig-blue" />
                      </div>
                    ) : (
                      tracks.map((tr) => {
                        const isPicked = selectedTrack?.id === tr.id;
                        const isPlaying = playingTrackId === tr.id;
                        return (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => handleSelectTrack(tr)}
                            className={`w-full p-2 rounded-xl flex items-center justify-between text-left text-xs transition-colors ${
                              isPicked
                                ? 'bg-ig-blue/20 border border-ig-blue/40'
                                : 'hover:bg-white/60 dark:hover:bg-white/10'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {tr.cover ? (
                                <img
                                  src={tr.cover}
                                  alt=""
                                  className="w-8 h-8 rounded-lg object-cover shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-ig-blue/20 flex items-center justify-center shrink-0">
                                  <Music2 className="w-4 h-4 text-ig-blue" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold truncate">{tr.title}</p>
                                <p className="text-[11px] text-ig-mutedDark truncate">
                                  {tr.artist}
                                </p>
                              </div>
                            </div>
                            <span className="p-1.5 rounded-full bg-ig-blue/15 text-ig-blue shrink-0">
                              {isPlaying ? (
                                <Pause className="w-3.5 h-3.5" />
                              ) : isPicked ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {submitting && (
            <div className="flex items-center justify-center gap-2 text-xs text-ig-blue py-1">
              <Loader2 className="w-4 h-4 animate-spin" /> Uploading your {mode}...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}