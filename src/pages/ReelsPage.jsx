import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Camera,
  Check,
  Copy,
  Film,
  Heart,
  Loader2,
  MessageCircle,
  Music2,
  Pause,
  Search,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';
import Avatar from '../components/Avatar';
import MediaAudioStudio from '../components/MediaAudioStudio';

function ReelItem({
  reel,
  isActive,
  muted,
  onToggleMute,
  onToggleLike,
  onOpenComments,
  onOpenShare,
  onDelete,
}) {
  const { user } = useAuth();
  const videoRef = useRef(null);
  const songAudioRef = useRef(null);
  const tapTimerRef = useRef(null);
  const lastTapRef = useRef(0);

  const [paused, setPaused] = useState(false);
  const [showBigHeart, setShowBigHeart] = useState(false);

  const isLiked = (reel.reel_likes || []).some((l) => l.user_id === user?.id);
  const likeCount = (reel.reel_likes || []).length;
  const commentCount = reel.reel_comments?.[0]?.count ?? 0;

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    if (isActive) {
      if (reel.video_start) vid.currentTime = Number(reel.video_start);
      vid.play().catch(() => {});
      setPaused(false);

      if (reel.song_url) {
        if (!songAudioRef.current) songAudioRef.current = new Audio();
        const aud = songAudioRef.current;
        const startAt = Number(reel.audio_start) || 0;
        const endAt = Number(reel.audio_end) || 30;
        aud.src = reel.song_url;
        aud.muted = muted;
        aud.currentTime = startAt;
        aud.ontimeupdate = () => {
          if (aud.currentTime >= endAt) aud.currentTime = startAt;
        };
        aud.play().catch(() => {});
      }
    } else {
      vid.pause();
      vid.currentTime = Number(reel.video_start) || 0;
      if (songAudioRef.current) {
        songAudioRef.current.pause();
      }
    }

    return () => {
      if (songAudioRef.current) songAudioRef.current.pause();
    };
  }, [isActive, reel]);

  useEffect(() => {
    if (songAudioRef.current) songAudioRef.current.muted = muted;
  }, [muted]);

  const togglePlayPause = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {});
      songAudioRef.current?.play().catch(() => {});
      setPaused(false);
    } else {
      vid.pause();
      songAudioRef.current?.pause();
      setPaused(true);
    }
  };

  const handleVideoInteraction = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      clearTimeout(tapTimerRef.current);
      setShowBigHeart(true);
      setTimeout(() => setShowBigHeart(false), 850);
      if (!isLiked) {
        onToggleLike(reel.id, false);
      }
    } else {
      tapTimerRef.current = setTimeout(() => {
        togglePlayPause();
      }, 280);
    }
    lastTapRef.current = now;
  };

  const displayAudioLabel = reel.song_title
    ? `${reel.song_title} • ${reel.song_artist}`
    : reel.audio_name || 'Original Audio';

  return (
    <div className="relative w-full h-full snap-start shrink-0 bg-black flex items-center justify-center overflow-hidden select-none">
      <video
        ref={videoRef}
        src={reel.video_url}
        loop
        muted={Boolean(reel.song_url) || muted}
        playsInline
        onClick={handleVideoInteraction}
        onTimeUpdate={(e) => {
          const end = Number(reel.video_end);
          const start = Number(reel.video_start) || 0;
          if (end > 0 && e.currentTarget.currentTime >= end) {
            e.currentTarget.currentTime = start;
            if (songAudioRef.current && reel.song_url) {
              songAudioRef.current.currentTime = Number(reel.audio_start) || 0;
            }
          }
        }}
        className="w-full h-full object-contain sm:object-cover cursor-pointer"
      />

      {paused && !showBigHeart && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-16 h-16 rounded-full bg-black/55 flex items-center justify-center text-white">
            <Pause className="w-7 h-7 fill-white" />
          </div>
        </div>
      )}

      {showBigHeart && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <Heart className="w-24 h-24 text-white fill-white drop-shadow-xl animate-heart-pop" />
        </div>
      )}

      <button
        type="button"
        onClick={onToggleMute}
        className="absolute top-16 right-4 z-20 p-2.5 rounded-full bg-black/55 hover:bg-black/75 text-white"
      >
        {muted ? (
          <VolumeX className="w-5 h-5" />
        ) : (
          <Volume2 className="w-5 h-5" />
        )}
      </button>

      <div className="absolute right-3 bottom-20 z-20 flex flex-col items-center gap-5 text-white">
        <button
          type="button"
          onClick={() => onToggleLike(reel.id, isLiked)}
          className="flex flex-col items-center gap-1 active:scale-125 transition-transform"
        >
          <Heart
            className={`w-7 h-7 ${isLiked ? 'text-ig-red fill-ig-red' : ''}`}
          />
          <span className="text-xs font-semibold">{likeCount}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenComments(reel)}
          className="flex flex-col items-center gap-1 active:scale-110 transition-transform"
        >
          <MessageCircle className="w-7 h-7" />
          <span className="text-xs font-semibold">{commentCount}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenShare(reel)}
          className="flex flex-col items-center gap-1 active:scale-110 transition-transform"
          title="Send in Chat"
        >
          <Send className="w-6 h-6" />
          <span className="text-[10px] font-medium">Share</span>
        </button>

        {reel.user_id === user?.id && (
          <button
            type="button"
            onClick={() => onDelete(reel.id)}
            className="p-2 rounded-full bg-black/55 text-ig-red hover:bg-black"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="absolute bottom-0 inset-x-0 z-10 p-4 pr-16 bg-gradient-to-t from-black/85 via-black/40 to-transparent text-white space-y-2">
        <div className="flex items-center gap-2.5">
          <Avatar
            src={reel.profiles?.avatar_url}
            username={reel.profiles?.username}
            size="sm"
            to={`/profile/${reel.profiles?.username}`}
          />
          <span className="text-sm font-semibold">
            @{reel.profiles?.username || 'creator'}
          </span>
        </div>

        {reel.caption && (
          <p className="text-xs leading-relaxed line-clamp-2">{reel.caption}</p>
        )}

        <div className="flex items-center gap-1.5 text-[11px] text-white/85">
          <Music2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{displayAudioLabel}</span>
        </div>
      </div>
    </div>
  );
}

export default function ReelsPage() {
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const containerRef = useRef(null);
  const fileInputRef = useRef(null);

  const [reels, setReels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false);

  // Upload Reel Modal State
  const [uploadOpen, setUploadOpen] = useState(false);
  const [videoFile, setVideoFile] = useState(null);
  const [videoPreview, setVideoPreview] = useState('');
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoStart, setVideoStart] = useState(0);
  const [videoEnd, setVideoEnd] = useState(0);
  const [selectedAudio, setSelectedAudio] = useState(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);

  // Comments Drawer State
  const [commentReel, setCommentReel] = useState(null);
  const [comments, setComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  // Share Reel to Chat Modal State
  const [shareReel, setShareReel] = useState(null);
  const [chatUsers, setChatUsers] = useState([]);
  const [shareSearch, setShareSearch] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const [sendingToId, setSendingToId] = useState('');
  const [sentUserIds, setSentUserIds] = useState(new Set());

  const loadReels = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('reels')
      .select(
        `
        id,
        user_id,
        video_url,
        caption,
        audio_name,
        song_title,
        song_artist,
        song_url,
        song_cover,
        audio_start,
        audio_end,
        video_start,
        video_end,
        created_at,
        profiles:user_id (id, username, full_name, avatar_url),
        reel_likes (user_id),
        reel_comments (count)
      `
      )
      .order('created_at', { ascending: false })
      .limit(50);

    if (!error) {
      const list = data || [];
      setReels(list);

      const targetReelId = searchParams.get('reel');
      if (targetReelId) {
        const foundIdx = list.findIndex((r) => r.id === targetReelId);
        if (foundIdx !== -1) {
          setActiveIndex(foundIdx);
          setTimeout(() => {
            if (containerRef.current) {
              containerRef.current.scrollTop =
                foundIdx * containerRef.current.clientHeight;
            }
          }, 120);
        }
      }
    }
    setLoading(false);
  }, [searchParams]);

  useEffect(() => {
    loadReels();
  }, [loadReels]);

  const openShareModal = async (reel) => {
    setShareReel(reel);
    setShareSearch('');
    setShareMessage('');
    setSentUserIds(new Set());

    if (user?.id) {
      const { data } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url')
        .neq('id', user.id)
        .limit(40);
      setChatUsers(data || []);
    }
  };

  const handleSendReelToUser = async (targetUser) => {
    if (!shareReel || !user || sendingToId) return;
    setSendingToId(targetUser.id);
    try {
      const creatorName = shareReel.profiles?.username || 'creator';
      const { error } = await supabase.from('messages').insert({
        sender_id: user.id,
        receiver_id: targetUser.id,
        content: shareMessage.trim() || `Shared a reel by @${creatorName}`,
        shared_reel_id: shareReel.id,
        shared_reel_url: shareReel.video_url,
        shared_reel_caption: shareReel.caption || '',
        shared_reel_owner: creatorName,
      });

      if (error) throw error;

      setSentUserIds((prev) => new Set(prev).add(targetUser.id));
      toast.success(`Sent reel to @${targetUser.username}!`);
    } catch (err) {
      toast.error(err.message || 'Could not send reel.');
    } finally {
      setSendingToId('');
    }
  };

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el || !el.clientHeight) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx !== activeIndex) setActiveIndex(idx);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoPreview) URL.revokeObjectURL(videoPreview);
    const url = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoPreview(url);
    setVideoStart(0);
    setVideoEnd(0);
    setVideoDuration(0);

    const tempVid = document.createElement('video');
    tempVid.src = url;
    tempVid.onloadedmetadata = () => {
      const dur = Math.max(1, Math.floor(tempVid.duration || 15));
      setVideoDuration(dur);
      setVideoEnd(Math.min(dur, 60));
    };
  };

  const handleUploadReel = async () => {
    if (!videoFile || !user || uploading) return;
    setUploading(true);
    try {
      let publicUrl = '';
      try {
        const res = await uploadMediaToBucket('reels', user.id, videoFile);
        publicUrl = res.publicUrl;
      } catch {
        const fallback = await uploadMediaToBucket('posts', user.id, videoFile);
        publicUrl = fallback.publicUrl;
      }

      let finalSongUrl = selectedAudio?.previewUrl || null;
      if (selectedAudio?.localFile) {
        try {
          const audRes = await uploadMediaToBucket(
            'audio',
            user.id,
            selectedAudio.localFile
          );
          finalSongUrl = audRes.publicUrl;
        } catch {
          const audFallback = await uploadMediaToBucket(
            'posts',
            user.id,
            selectedAudio.localFile
          );
          finalSongUrl = audFallback.publicUrl;
        }
      }

      const { error } = await supabase.from('reels').insert({
        user_id: user.id,
        video_url: publicUrl,
        caption: caption.trim() || null,
        audio_name: selectedAudio
          ? `${selectedAudio.title} • ${selectedAudio.artist}`
          : `${profile?.username || 'Original'} • Original Audio`,
        song_title: selectedAudio?.title || null,
        song_artist: selectedAudio?.artist || null,
        song_url: finalSongUrl,
        song_cover: selectedAudio?.cover || null,
        audio_start: selectedAudio ? Number(selectedAudio.start || 0) : 0,
        audio_end: selectedAudio
          ? Number(selectedAudio.end || selectedAudio.duration || 30)
          : null,
        video_start: Number(videoStart || 0),
        video_end: videoEnd > 0 ? Number(videoEnd) : null,
      });

      if (error) throw error;

      toast.success('Reel uploaded!');
      setUploadOpen(false);
      setVideoFile(null);
      if (videoPreview) URL.revokeObjectURL(videoPreview);
      setVideoPreview('');
      setCaption('');
      setSelectedAudio(null);
      setActiveIndex(0);
      loadReels();
    } catch (err) {
      toast.error(err.message || 'Could not upload reel.');
    } finally {
      setUploading(false);
    }
  };

  const handleToggleLike = async (reelId, currentlyLiked) => {
    if (!user) return;
    setReels((prev) =>
      prev.map((r) => {
        if (r.id !== reelId) return r;
        const nextLikes = currentlyLiked
          ? (r.reel_likes || []).filter((l) => l.user_id !== user.id)
          : [...(r.reel_likes || []), { user_id: user.id }];
        return { ...r, reel_likes: nextLikes };
      })
    );

    if (currentlyLiked) {
      await supabase
        .from('reel_likes')
        .delete()
        .match({ reel_id: reelId, user_id: user.id });
    } else {
      await supabase
        .from('reel_likes')
        .insert({ reel_id: reelId, user_id: user.id });
    }
  };

  const handleDeleteReel = async (reelId) => {
    setReels((prev) => prev.filter((r) => r.id !== reelId));
    await supabase.from('reels').delete().eq('id', reelId);
    toast.success('Reel deleted');
  };

  const openReelComments = async (reel) => {
    setCommentReel(reel);
    setLoadingComments(true);
    const { data } = await supabase
      .from('reel_comments')
      .select(
        'id, user_id, content, created_at, profiles:user_id (username, avatar_url)'
      )
      .eq('reel_id', reel.id)
      .order('created_at', { ascending: true });
    setComments(data || []);
    setLoadingComments(false);
  };

  const handleAddReelComment = async (e) => {
    e.preventDefault();
    const clean = commentText.trim();
    if (!clean || !commentReel || !user || sendingComment) return;
    setSendingComment(true);
    const { data, error } = await supabase
      .from('reel_comments')
      .insert({
        reel_id: commentReel.id,
        user_id: user.id,
        content: clean,
      })
      .select(
        'id, user_id, content, created_at, profiles:user_id (username, avatar_url)'
      )
      .single();

    if (!error && data) {
      const next = [...comments, data];
      setComments(next);
      setCommentText('');
      setReels((prev) =>
        prev.map((r) =>
          r.id === commentReel.id
            ? { ...r, reel_comments: [{ count: next.length }] }
            : r
        )
      );
    }
    setSendingComment(false);
  };

  const handleDeleteReelComment = async (commentId) => {
    const next = comments.filter((c) => c.id !== commentId);
    setComments(next);
    setReels((prev) =>
      prev.map((r) =>
        r.id === commentReel?.id
          ? { ...r, reel_comments: [{ count: next.length }] }
          : r
      )
    );
    await supabase.from('reel_comments').delete().eq('id', commentId);
  };

  const filteredShareUsers = chatUsers.filter((u) => {
    const q = shareSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      (u.full_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="relative max-w-[430px] mx-auto h-[calc(100vh-7rem)] md:h-[calc(100vh-2rem)] md:my-4 bg-black sm:rounded-2xl overflow-hidden border-0 sm:border border-ig-borderDark">
      <div className="absolute top-0 inset-x-0 z-20 p-4 flex items-center justify-between text-white bg-gradient-to-b from-black/75 to-transparent">
        <h1 className="text-lg font-bold">Reels</h1>
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-xs font-semibold"
        >
          <Camera className="w-4 h-4" /> Create
        </button>
      </div>

      {loading ? (
        <div className="w-full h-full flex items-center justify-center text-white">
          <Loader2 className="w-7 h-7 animate-spin text-ig-blue" />
        </div>
      ) : reels.length === 0 ? (
        <div className="w-full h-full flex flex-col items-center justify-center text-center text-white p-6 space-y-3">
          <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center">
            <Film className="w-8 h-8 text-ig-blue" />
          </div>
          <h2 className="text-lg font-bold">No Reels yet</h2>
          <p className="text-xs text-neutral-400 max-w-xs">
            Select any video, crop its length, and add Bollywood/Hindi music!
          </p>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="px-4 py-2 rounded-lg bg-ig-blue text-white text-xs font-semibold"
          >
            Upload First Reel
          </button>
        </div>
      ) : (
        <div
          ref={containerRef}
          onScroll={handleScroll}
          className="w-full h-full overflow-y-scroll snap-y snap-mandatory no-scrollbar"
        >
          {reels.map((reel, idx) => (
            <ReelItem
              key={reel.id}
              reel={reel}
              isActive={idx === activeIndex}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onToggleLike={handleToggleLike}
              onOpenComments={openReelComments}
              onOpenShare={openShareModal}
              onDelete={handleDeleteReel}
            />
          ))}
        </div>
      )}

      {/* Share Reel to Chat (DM) Modal */}
      {shareReel && (
        <div
          onClick={() => setShareReel(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-[72vh] sm:h-auto sm:max-h-[82vh] bg-white dark:bg-ig-surface text-black dark:text-white rounded-t-2xl sm:rounded-2xl border border-ig-borderLight dark:border-ig-borderDark flex flex-col overflow-hidden"
          >
            <div className="h-12 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between shrink-0">
              <span className="w-5" />
              <span className="text-sm font-semibold">Share Reel</span>
              <button type="button" onClick={() => setShareReel(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 space-y-3 flex-1 overflow-y-auto">
              <div className="flex items-center gap-3 p-2.5 rounded-xl bg-neutral-100 dark:bg-ig-elevated">
                <video
                  src={shareReel.video_url}
                  muted
                  className="w-11 h-14 rounded-lg object-cover bg-black shrink-0"
                />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold truncate">
                    Reel by @{shareReel.profiles?.username || 'creator'}
                  </p>
                  <p className="text-[11px] text-ig-mutedDark truncate">
                    {shareReel.caption || 'Watch this reel'}
                  </p>
                </div>
              </div>

              <input
                type="text"
                placeholder="Write a message (optional)..."
                value={shareMessage}
                onChange={(e) => setShareMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-neutral-100 dark:bg-ig-elevated border border-ig-borderLight dark:border-ig-borderDark focus:outline-none"
              />

              <div className="relative">
                <Search className="w-4 h-4 text-ig-mutedDark absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search people to send..."
                  value={shareSearch}
                  onChange={(e) => setShareSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-neutral-100 dark:bg-ig-elevated focus:outline-none"
                />
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {filteredShareUsers.length === 0 ? (
                  <p className="py-8 text-center text-xs text-ig-mutedDark">
                    Koi user nahi mila. Dusra account banakar chat mein bhejein!
                  </p>
                ) : (
                  filteredShareUsers.map((u) => {
                    const isSent = sentUserIds.has(u.id);
                    const isSendingThis = sendingToId === u.id;
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-neutral-50 dark:hover:bg-ig-elevated"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            src={u.avatar_url}
                            username={u.username}
                            size="sm"
                          />
                          <div className="min-w-0 text-xs">
                            <p className="font-semibold truncate">
                              {u.full_name || u.username}
                            </p>
                            <p className="text-[11px] text-ig-mutedDark truncate">
                              @{u.username}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isSent || isSendingThis}
                          onClick={() => handleSendReelToUser(u)}
                          className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${
                            isSent
                              ? 'bg-neutral-200 dark:bg-neutral-800 text-ig-mutedDark'
                              : 'bg-ig-blue hover:bg-ig-blueHover text-white'
                          }`}
                        >
                          {isSendingThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isSent ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Sent
                            </>
                          ) : (
                            'Send'
                          )}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="p-3 border-t border-ig-borderLight dark:border-ig-borderDark shrink-0">
              <button
                type="button"
                onClick={() => {
                  const url = `${window.location.origin}/reels?reel=${shareReel.id}`;
                  navigator.clipboard?.writeText(url);
                  toast.success('Reel link copied!');
                }}
                className="w-full py-2 rounded-xl border border-ig-borderLight dark:border-ig-borderDark text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-900"
              >
                <Copy className="w-3.5 h-3.5" /> Copy Reel Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Reel Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto">
          <div className="w-full max-w-sm bg-white dark:bg-ig-surface text-black dark:text-white rounded-2xl border border-ig-borderLight dark:border-ig-borderDark overflow-hidden my-auto">
            <div className="h-12 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between">
              <button
                type="button"
                disabled={uploading}
                onClick={() => setUploadOpen(false)}
              >
                <X className="w-5 h-5" />
              </button>
              <span className="text-sm font-semibold">New Reel</span>
              <span className="w-5" />
            </div>

            <div className="p-4 space-y-3 max-h-[82vh] overflow-y-auto">
              {!videoPreview ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="h-56 rounded-xl border-2 border-dashed border-ig-borderLight dark:border-ig-borderDark flex flex-col items-center justify-center cursor-pointer hover:border-ig-blue"
                >
                  <Film className="w-10 h-10 text-ig-blue mb-2" />
                  <p className="text-sm font-medium">
                    Select a video from device
                  </p>
                  <p className="text-xs text-ig-mutedDark mt-1">
                    Crop video & add song
                  </p>
                </div>
              ) : (
                <div>
                  <video
                    src={videoPreview}
                    autoPlay
                    loop
                    muted
                    onLoadedMetadata={(e) => {
                      e.currentTarget.currentTime = videoStart;
                    }}
                    onTimeUpdate={(e) => {
                      if (
                        videoEnd > 0 &&
                        e.currentTarget.currentTime >= videoEnd
                      ) {
                        e.currentTarget.currentTime = videoStart;
                      }
                    }}
                    className="w-full h-56 rounded-xl bg-black object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-1.5 text-xs text-ig-blue font-semibold hover:underline"
                  >
                    Change video
                  </button>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                onChange={handleFileChange}
                className="hidden"
              />

              {videoPreview && (
                <MediaAudioStudio
                  mediaType="video"
                  videoDuration={videoDuration}
                  videoStart={videoStart}
                  videoEnd={videoEnd}
                  onVideoTrimChange={(s, e) => {
                    setVideoStart(s);
                    setVideoEnd(e);
                  }}
                  selectedAudio={selectedAudio}
                  onAudioChange={setSelectedAudio}
                  maxClipSeconds={60}
                />
              )}

              <input
                type="text"
                maxLength={500}
                placeholder="Write a reel caption..."
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs bg-neutral-100 dark:bg-ig-elevated border border-ig-borderLight dark:border-ig-borderDark focus:outline-none"
              />

              <button
                type="button"
                disabled={!videoFile || uploading}
                onClick={handleUploadReel}
                className="w-full py-2.5 rounded-lg bg-ig-blue hover:bg-ig-blueHover disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                {uploading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  'Share Reel'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reel Comments Drawer */}
      {commentReel && (
        <div
          onClick={() => setCommentReel(null)}
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-[65vh] bg-white dark:bg-ig-surface text-black dark:text-white rounded-t-2xl sm:rounded-2xl border border-ig-borderDark flex flex-col overflow-hidden"
          >
            <div className="h-11 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between">
              <span className="w-5" />
              <span className="text-xs font-semibold">Reel Comments</span>
              <button type="button" onClick={() => setCommentReel(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingComments ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-ig-blue" />
                </div>
              ) : comments.length === 0 ? (
                <p className="text-center text-xs text-ig-mutedDark py-12">
                  No comments yet. Be the first!
                </p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5 text-xs">
                    <Avatar
                      src={c.profiles?.avatar_url}
                      username={c.profiles?.username}
                      size="xs"
                    />
                    <div className="flex-1 min-w-0 break-words">
                      <span className="font-semibold mr-1.5">
                        {c.profiles?.username}
                      </span>
                      <span>{c.content}</span>
                    </div>
                    {c.user_id === user?.id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteReelComment(c.id)}
                        className="text-ig-mutedDark hover:text-ig-red"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleAddReelComment}
              className="p-3 border-t border-ig-borderLight dark:border-ig-borderDark flex gap-2"
            >
              <input
                type="text"
                placeholder="Add a comment..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                className="flex-1 bg-transparent text-xs focus:outline-none"
              />
              <button
                type="submit"
                disabled={!commentText.trim() || sendingComment}
                className="text-xs font-semibold text-ig-blue disabled:opacity-40"
              >
                Post
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
