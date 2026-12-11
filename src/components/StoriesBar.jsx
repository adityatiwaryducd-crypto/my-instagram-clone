import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Loader2,
  Music2,
  Pause,
  Play,
  Plus,
  Scissors,
  Search,
  Upload,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';
import Avatar from './Avatar';

const PHOTO_DURATION_PRESETS = [5, 10, 15, 30, 45, 60];

function formatSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export default function StoriesBar() {
  const { user, profile } = useAuth();
  const galleryInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const previewVideoRef = useRef(null);
  const audioRef = useRef(null);

  const [storyUsers, setStoryUsers] = useState([]);
  const [myHasStory, setMyHasStory] = useState(false);

  // Add Story Composer Modal states
  const [composerOpen, setComposerOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [mediaType, setMediaType] = useState('image');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);

  // Fixed Photo Duration state (default 15s for photos so it never plays infinitely)
  const [photoDuration, setPhotoDuration] = useState(15);

  // Video Range states
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoStart, setVideoStart] = useState(0);
  const [videoEnd, setVideoEnd] = useState(0);

  // Music Search states (up to 30s clip, repeats if photo/video > 30s)
  const [musicOpen, setMusicOpen] = useState(false);
  const [musicQuery, setMusicQuery] = useState('');
  const [tracks, setTracks] = useState([]);
  const [searchingMusic, setSearchingMusic] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [playingTrackId, setPlayingTrackId] = useState(null);
  const [audioStart, setAudioStart] = useState(0);
  const [audioDuration, setAudioDuration] = useState(30);

  const loadStories = useCallback(async () => {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data } = await supabase
      .from('stories')
      .select(
        `
        id,
        user_id,
        created_at,
        profiles:user_id (id, username, full_name, avatar_url)
      `
      )
      .gt('created_at', since24h)
      .order('created_at', { ascending: false });

    if (!data) return;

    const seen = new Set();
    const others = [];
    let mine = false;

    for (const s of data) {
      if (s.user_id === user?.id) {
        mine = true;
      } else if (!seen.has(s.user_id) && s.profiles) {
        seen.add(s.user_id);
        others.push(s.profiles);
      }
    }

    setMyHasStory(mine);
    setStoryUsers(others);
  }, [user?.id]);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  const searchTracks = async (term) => {
    setSearchingMusic(true);
    try {
      const q = encodeURIComponent(term.trim() || 'bollywood hits');
      const res = await fetch(
        `https://itunes.apple.com/search?term=${q}&media=music&entity=song&limit=10`
      );
      const json = await res.json();
      setTracks(
        (json.results || [])
          .filter((r) => r.previewUrl)
          .map((r) => ({
            id: String(r.trackId),
            title: r.trackName,
            artist: r.artistName,
            previewUrl: r.previewUrl,
          }))
      );
    } catch {
      // ignore
    } finally {
      setSearchingMusic(false);
    }
  };

  const handleSelectTrack = (track) => {
    if (!audioRef.current) audioRef.current = new Audio();
    const audio = audioRef.current;

    if (playingTrackId === track.id) {
      audio.pause();
      setPlayingTrackId(null);
      return;
    }

    audio.src = track.previewUrl;
    audio.currentTime = 0;
    audio.play().catch(() => {});
    setSelectedTrack(track);
    setPlayingTrackId(track.id);
    setAudioStart(0);
    setAudioDuration(30);
  };

  const handleFilePicked = (e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const isVid = picked.type.startsWith('video/');
    setFile(picked);
    setPreviewUrl(URL.createObjectURL(picked));
    setMediaType(isVid ? 'video' : 'image');
    setPhotoDuration(15);
    setVideoDuration(0);
    setVideoStart(0);
    setVideoEnd(0);
    setComposerOpen(true);
  };

  const closeComposer = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl('');
    setCaption('');
    setSelectedTrack(null);
    setPlayingTrackId(null);
    setMusicOpen(false);
    setComposerOpen(false);
  };

  const handlePublishStory = async () => {
    if (!file || !user?.id || uploading) return;
    setUploading(true);
    try {
      const { publicUrl } = await uploadMediaToBucket('stories', user.id, file);

      const finalStart = mediaType === 'video' ? videoStart : 0;
      const finalEnd = mediaType === 'video' ? videoEnd : photoDuration;

      const payload = {
        user_id: user.id,
        media_url: publicUrl,
        media_type: mediaType,
        caption: caption.trim() || null,
        song_title: selectedTrack?.title || null,
        song_artist: selectedTrack?.artist || null,
        song_url: selectedTrack?.previewUrl || null,
        audio_start: audioStart,
        audio_end: audioStart + audioDuration,
        video_start: finalStart,
        video_end: finalEnd,
      };

      let { error } = await supabase.from('stories').insert(payload);
      if (error) {
        const fallback = await supabase.from('stories').insert({
          user_id: user.id,
          media_url: publicUrl,
          media_type: mediaType,
        });
        error = fallback.error;
      }

      if (error) throw error;
      toast.success('Added to your story!');
      closeComposer();
      loadStories();
    } catch (err) {
      toast.error(err.message || 'Could not share story.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <div className="px-3 sm:px-0 mb-4 flex items-center gap-3.5 overflow-x-auto no-scrollbar">
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*,video/*"
          onChange={handleFilePicked}
          className="hidden"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*,video/*"
          capture="environment"
          onChange={handleFilePicked}
          className="hidden"
        />

        {/* Current User Story Avatar + '+' Add Button */}
        <div className="flex flex-col items-center shrink-0 w-18">
          <div className="relative">
            <Avatar
              src={profile?.avatar_url}
              username={profile?.username}
              userId={user?.id}
              hasStory={myHasStory}
              size="lg"
            />
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              title="Add to your story"
              className="ig-tap absolute bottom-0 right-0 w-6 h-6 rounded-full bg-ig-blue text-white flex items-center justify-center ring-2 ring-white dark:ring-[#07080c] shadow-md"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <span className="text-[11px] text-ig-mutedDark mt-1.5 truncate w-full text-center">
            Your story
          </span>
        </div>

        {/* Friends' Stories */}
        {storyUsers.map((u) => (
          <div key={u.id} className="flex flex-col items-center shrink-0 w-18">
            <Avatar
              src={u.avatar_url}
              username={u.username}
              userId={u.id}
              hasStory
              size="lg"
            />
            <span className="text-[11px] text-ig-mutedDark mt-1.5 truncate w-full text-center">
              {u.username}
            </span>
          </div>
        ))}
      </div>

      {/* Add Story Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-md bg-[#14161f] text-white rounded-3xl border border-white/15 p-4 space-y-3.5 max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between">
              <button type="button" onClick={closeComposer} className="p-1">
                <X className="w-5 h-5" />
              </button>
              <h2 className="text-sm font-bold">Add to your story</h2>
              <div className="w-6" />
            </div>

            {/* Preview */}
            <div className="w-full aspect-[9/13] max-h-72 bg-black rounded-2xl overflow-hidden flex items-center justify-center">
              {mediaType === 'video' ? (
                <video
                  ref={previewVideoRef}
                  src={previewUrl}
                  controls
                  autoPlay
                  loop
                  muted={Boolean(selectedTrack)}
                  onLoadedMetadata={(e) => {
                    const dur = Math.max(1, Math.floor(e.currentTarget.duration || 1));
                    setVideoDuration(dur);
                    setVideoStart(0);
                    setVideoEnd(dur);
                  }}
                  onTimeUpdate={(e) => {
                    if (videoEnd > 0 && e.currentTarget.currentTime >= videoEnd) {
                      e.currentTarget.currentTime = videoStart;
                    }
                  }}
                  className="w-full h-full object-contain"
                />
              ) : (
                <img
                  src={previewUrl}
                  alt="Story preview"
                  className="w-full h-full object-contain"
                />
              )}
            </div>

            {/* Fixed Duration Selector for Photo Stories (stops & closes automatically after chosen seconds) */}
            {mediaType === 'image' && (
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2 text-xs">
                <div className="flex items-center justify-between font-semibold">
                  <span className="flex items-center gap-1.5 text-ig-blue">
                    <Clock className="w-3.5 h-3.5" /> Photo Story Duration
                  </span>
                  <span>{photoDuration}s (Auto-closes after {photoDuration}s)</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PHOTO_DURATION_PRESETS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setPhotoDuration(sec)}
                      className={`px-3 py-1 rounded-xl font-semibold transition-colors ${
                        photoDuration === sec
                          ? 'bg-ig-blue text-white'
                          : 'bg-white/10 text-white/75 hover:bg-white/20'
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

            {/* Video Range Control */}
            {mediaType === 'video' && videoDuration > 1 && (
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2 text-xs">
                <div className="flex items-center justify-between font-semibold">
                  <span className="flex items-center gap-1.5 text-ig-blue">
                    <Scissors className="w-3.5 h-3.5" /> Video Range
                  </span>
                  <span>
                    {formatSec(videoStart)} – {formatSec(videoEnd)} ({videoEnd - videoStart}s)
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-[11px] text-white/60 mb-1">
                      Start: {formatSec(videoStart)}
                    </p>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, videoDuration - 1)}
                      value={videoStart}
                      onChange={(e) => {
                        const s = Number(e.target.value);
                        setVideoStart(s);
                        if (videoEnd <= s) setVideoEnd(videoDuration);
                        if (previewVideoRef.current) previewVideoRef.current.currentTime = s;
                      }}
                      className="w-full accent-ig-blue"
                    />
                  </div>
                  <div>
                    <p className="text-[11px] text-white/60 mb-1">
                      End: {formatSec(videoEnd)}
                    </p>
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
              </div>
            )}

            {/* Add Music Toggle */}
            <button
              type="button"
              onClick={() => {
                setMusicOpen((o) => !o);
                if (!tracks.length) searchTracks('trending bollywood');
              }}
              className="w-full py-2.5 px-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-ig-blue flex items-center justify-center gap-2"
            >
              <Music2 className="w-4 h-4" />
              <span>
                {selectedTrack
                  ? `♪ ${selectedTrack.title} (${audioDuration}s)`
                  : 'Add Music (30s clip, auto-repeats if longer)'}
              </span>
            </button>

            {musicOpen && (
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2 text-xs">
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-white/50 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search song..."
                      value={musicQuery}
                      onChange={(e) => setMusicQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && searchTracks(musicQuery)}
                      className="w-full pl-8 pr-2 py-1.5 rounded-xl bg-black/40 border border-white/10 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => searchTracks(musicQuery)}
                    className="ig-primary-btn px-3 py-1.5 rounded-xl font-semibold"
                  >
                    Find
                  </button>
                </div>

                {selectedTrack && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-white/70">
                      <span>Music clip duration (max 30s)</span>
                      <span>{audioDuration}s</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={30}
                      value={audioDuration}
                      onChange={(e) => setAudioDuration(Number(e.target.value))}
                      className="w-full accent-ig-blue"
                    />
                  </div>
                )}

                <div className="max-h-28 overflow-y-auto space-y-1">
                  {searchingMusic ? (
                    <div className="py-3 flex justify-center">
                      <Loader2 className="w-4 h-4 animate-spin text-ig-blue" />
                    </div>
                  ) : (
                    tracks.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => handleSelectTrack(tr)}
                        className={`w-full p-2 rounded-xl flex items-center justify-between text-left ${
                          selectedTrack?.id === tr.id
                            ? 'bg-ig-blue/25 border border-ig-blue/40'
                            : 'hover:bg-white/10'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{tr.title}</p>
                          <p className="text-[10px] text-white/60 truncate">{tr.artist}</p>
                        </div>
                        {playingTrackId === tr.id ? (
                          <Pause className="w-3.5 h-3.5 text-ig-blue shrink-0" />
                        ) : selectedTrack?.id === tr.id ? (
                          <Check className="w-3.5 h-3.5 text-ig-blue shrink-0" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-ig-blue shrink-0" />
                        )}
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <input
              type="text"
              placeholder="Add a caption to your story..."
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-xs focus:outline-none"
            />

            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="py-2.5 px-2 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-1"
              >
                <Camera className="w-3.5 h-3.5" /> Camera
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="py-2.5 px-2 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" /> Change
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={handlePublishStory}
                className="ig-primary-btn py-2.5 px-2 rounded-2xl text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Share Story'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}