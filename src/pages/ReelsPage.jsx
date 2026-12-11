import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  Heart,
  Loader2,
  MessageCircle,
  Music2,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Avatar from '../components/Avatar';
import CommentsModal from '../components/CommentsModal';

export default function ReelsPage() {
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const containerRef = useRef(null);
  const audioRef = useRef(null);
  const videoRefs = useRef(new Map());
  const videoElRefs = useRef(new Map());

  const [reels, setReels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(false);
  const [activeReelId, setActiveReelId] = useState(null);
  const [activeCommentReel, setActiveCommentReel] = useState(null);

  const [shareReel, setShareReel] = useState(null);
  const [chatUsers, setChatUsers] = useState([]);
  const [sentUserIds, setSentUserIds] = useState(new Set());
  const [sendingToId, setSendingToId] = useState(null);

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
      .limit(40);

    if (!error && data) {
      setReels(data);
      const targetId = searchParams.get('reel');
      if (targetId && data.some((r) => r.id === targetId)) {
        setActiveReelId(targetId);
        setTimeout(() => {
          videoRefs.current.get(targetId)?.scrollIntoView({ behavior: 'instant' });
        }, 80);
      } else if (data[0]) {
        setActiveReelId(data[0].id);
      }
    }
    setLoading(false);
  }, [searchParams]);

  useEffect(() => {
    loadReels();
  }, [loadReels]);

  // Detect strictly which single reel is currently snapped in full view on screen
  useEffect(() => {
    const rootEl = containerRef.current;
    if (!rootEl || reels.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
            const visibleId = entry.target.getAttribute('data-reel-id');
            if (visibleId) {
              setActiveReelId(visibleId);
            }
          }
        }
      },
      {
        root: rootEl,
        threshold: [0.65, 0.85],
      }
    );

    videoRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [reels]);

  // Lock attached song directly to active video's currentTime
  const syncAudioToVideoTime = useCallback(
    (reel, videoTimeSec = 0) => {
      if (!audioRef.current) audioRef.current = new Audio();
      const audio = audioRef.current;

      if (!reel?.song_url) {
        audio.pause();
        audio.src = '';
        return;
      }

      if (audio.src !== reel.song_url) {
        audio.src = reel.song_url;
      }

      const clipStart = Number(reel.audio_start) || 0;
      const rawClipEnd = Number(reel.audio_end) || 30;
      const clipDuration = Math.max(5, rawClipEnd - clipStart);
      const videoStart = Number(reel.video_start) || 0;
      const elapsedVideo = Math.max(0, videoTimeSec - videoStart);

      const targetAudioTime = clipStart + (elapsedVideo % clipDuration);

      audio.muted = muted;
      if (Math.abs(audio.currentTime - targetAudioTime) > 0.45) {
        audio.currentTime = targetAudioTime;
      }
      if (audio.paused) {
        audio.play().catch(() => {});
      }
    },
    [muted]
  );

  // Strictly pause & mute EVERY off-screen reel; play ONLY the single active reel on screen
  useEffect(() => {
    videoElRefs.current.forEach((vidEl, id) => {
      if (!vidEl) return;
      if (id !== activeReelId) {
        vidEl.pause();
        vidEl.muted = true;
      }
    });

    const currentReel = reels.find((r) => r.id === activeReelId);
    const activeVid = videoElRefs.current.get(activeReelId);

    if (activeVid && currentReel) {
      const startAt = Number(currentReel.video_start) || 0;
      const hasSong = Boolean(currentReel.song_url);

      activeVid.muted = hasSong || muted;
      activeVid.currentTime = startAt;
      activeVid.play().catch(() => {});
      syncAudioToVideoTime(currentReel, startAt);
    } else if (audioRef.current) {
      audioRef.current.pause();
    }

    return () => {
      if (audioRef.current) audioRef.current.pause();
    };
  }, [activeReelId, reels, muted, syncAudioToVideoTime]);

  // Pause everything immediately if user leaves Reels tab/page
  useEffect(() => {
    return () => {
      videoElRefs.current.forEach((vidEl) => {
        if (vidEl) {
          vidEl.pause();
          vidEl.muted = true;
        }
      });
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  const handleToggleReelLike = async (reelId, currentlyLiked) => {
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
      await supabase.from('reel_likes').delete().match({ reel_id: reelId, user_id: user.id });
    } else {
      await supabase.from('reel_likes').insert({ reel_id: reelId, user_id: user.id });
    }
  };

  const handleDeleteReel = async (reelId) => {
    const prev = reels;
    setReels((r) => r.filter((item) => item.id !== reelId));
    const { error } = await supabase.from('reels').delete().eq('id', reelId);
    if (error) {
      setReels(prev);
      toast.error('Could not delete reel.');
    } else {
      toast.success('Reel deleted');
    }
  };

  const handleOpenShare = async (reel) => {
    setShareReel(reel);
    setSentUserIds(new Set());
    if (!user?.id) return;
    const { data } = await supabase
      .from('profiles')
      .select('id, username, full_name, avatar_url')
      .neq('id', user.id)
      .limit(30);
    setChatUsers(data || []);
  };

  const handleSendReelToUser = async (recipient) => {
    if (!user || !shareReel || sendingToId) return;
    setSendingToId(recipient.id);

    const ownerName = shareReel.profiles?.username || 'creator';
    const fallbackText = `Shared a reel by @${ownerName}`;

    let { error } = await supabase.from('messages').insert({
      sender_id: user.id,
      receiver_id: recipient.id,
      content: fallbackText,
      shared_reel_id: shareReel.id,
      shared_reel_url: shareReel.video_url,
      shared_reel_caption: shareReel.caption || '',
      shared_reel_owner: ownerName,
    });

    if (error) {
      const retry = await supabase.from('messages').insert({
        sender_id: user.id,
        receiver_id: recipient.id,
        content: `${fallbackText}: ${shareReel.video_url}`,
      });
      error = retry.error;
    }

    if (error) {
      toast.error(error.message || 'Could not send reel.');
    } else {
      setSentUserIds((prev) => new Set(prev).add(recipient.id));
      toast.success(`Sent to @${recipient.username}`);
    }
    setSendingToId(null);
  };

  if (loading) {
    return (
      <div className="h-[calc(100dvh-7rem)] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-ig-blue" />
      </div>
    );
  }

  if (reels.length === 0) {
    return (
      <div className="h-[calc(100dvh-7rem)] flex flex-col items-center justify-center text-center px-6 space-y-2">
        <p className="text-lg font-bold">No Reels Yet</p>
        <p className="text-xs text-ig-mutedDark">
          Tap the + icon and switch to Reel to upload your first vertical video!
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full max-w-[430px] mx-auto h-[calc(100dvh-7rem)] md:h-[calc(100dvh-2rem)] md:my-4 overflow-y-scroll snap-y snap-mandatory overscroll-y-contain no-scrollbar sm:rounded-3xl bg-black shadow-2xl"
    >
      {reels.map((reel) => {
        const isActive = activeReelId === reel.id;
        const isLiked = (reel.reel_likes || []).some((l) => l.user_id === user?.id);
        const likeCount = (reel.reel_likes || []).length;
        const commentCount = reel.reel_comments?.[0]?.count ?? 0;
        const isOwn = reel.user_id === user?.id;
        const hasSong = Boolean(reel.song_url);

        return (
          <div
            key={reel.id}
            data-reel-id={reel.id}
            ref={(el) => {
              if (el) videoRefs.current.set(reel.id, el);
              else videoRefs.current.delete(reel.id);
            }}
            className="relative w-full h-full shrink-0 snap-start snap-always flex items-center justify-center bg-black overflow-hidden"
          >
            <video
              ref={(el) => {
                if (el) videoElRefs.current.set(reel.id, el);
                else videoElRefs.current.delete(reel.id);
              }}
              src={reel.video_url}
              playsInline
              preload="metadata"
              muted={!isActive || hasSong || muted}
              onClick={(e) => {
                if (!isActive) {
                  setActiveReelId(reel.id);
                  return;
                }
                if (e.currentTarget.paused) {
                  e.currentTarget.play().catch(() => {});
                  if (hasSong) syncAudioToVideoTime(reel, e.currentTarget.currentTime);
                } else {
                  e.currentTarget.pause();
                  if (audioRef.current) audioRef.current.pause();
                }
              }}
              onLoadedMetadata={(e) => {
                if (reel.video_start) {
                  e.currentTarget.currentTime = Number(reel.video_start);
                }
              }}
              onTimeUpdate={(e) => {
                const vid = e.currentTarget;
                if (!isActive) {
                  if (!vid.paused) vid.pause();
                  return;
                }

                const end = Number(reel.video_end);
                const start = Number(reel.video_start) || 0;

                if (end > 0 && vid.currentTime >= end) {
                  vid.currentTime = start;
                }

                if (hasSong && !vid.paused) {
                  syncAudioToVideoTime(reel, vid.currentTime);
                }
              }}
              onEnded={(e) => {
                if (!isActive) return;
                const start = Number(reel.video_start) || 0;
                e.currentTarget.currentTime = start;
                e.currentTarget.play().catch(() => {});
                if (hasSong) {
                  syncAudioToVideoTime(reel, start);
                }
              }}
              className="w-full h-full object-contain cursor-pointer"
            />

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="ig-tap absolute top-4 right-4 p-2.5 rounded-full bg-black/55 backdrop-blur-xs text-white"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <div className="absolute right-3 bottom-20 flex flex-col items-center gap-5 text-white">
              <button
                type="button"
                onClick={() => handleToggleReelLike(reel.id, isLiked)}
                className="ig-tap flex flex-col items-center gap-1"
              >
                <Heart className={`w-7 h-7 ${isLiked ? 'text-ig-red fill-ig-red' : ''}`} />
                <span className="text-xs font-semibold">{likeCount}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveCommentReel(reel)}
                className="ig-tap flex flex-col items-center gap-1"
              >
                <MessageCircle className="w-7 h-7" />
                <span className="text-xs font-semibold">{commentCount}</span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenShare(reel)}
                className="ig-tap flex flex-col items-center gap-1"
              >
                <Send className="w-7 h-7" />
                <span className="text-[11px] font-medium">Share</span>
              </button>

              {isOwn && (
                <button
                  type="button"
                  onClick={() => handleDeleteReel(reel.id)}
                  className="ig-tap p-2 rounded-full bg-black/50 text-ig-red"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
            </div>

            <div className="absolute bottom-0 inset-x-0 p-4 pr-16 bg-gradient-to-t from-black/85 via-black/40 to-transparent text-white space-y-2">
              <Link
                to={`/profile/${reel.profiles?.username}`}
                className="flex items-center gap-2.5"
              >
                <Avatar
                  src={reel.profiles?.avatar_url}
                  username={reel.profiles?.username}
                  disableStoryClick
                  size="sm"
                />
                <span className="text-sm font-bold">{reel.profiles?.username}</span>
              </Link>

              {reel.caption && <p className="text-xs line-clamp-2">{reel.caption}</p>}

              <div className="flex items-center gap-1.5 text-xs text-white/85">
                <Music2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">
                  {reel.song_title
                    ? `${reel.song_title} • ${reel.song_artist}`
                    : reel.audio_name || `Original audio • ${profile?.username}`}
                </span>
              </div>
            </div>
          </div>
        );
      })}

      {/* Share Reel to Direct Messages Sheet */}
      {shareReel && (
        <div
          onClick={() => setShareReel(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#12141f] text-black dark:text-white rounded-t-3xl sm:rounded-3xl border border-ig-borderLight dark:border-white/15 p-4 space-y-3 max-h-[75vh] flex flex-col"
          >
            <div className="flex items-center justify-between pb-2 border-b border-ig-borderLight dark:border-white/10">
              <h3 className="text-sm font-bold">Send Reel to</h3>
              <button type="button" onClick={() => setShareReel(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 py-1">
              {chatUsers.length === 0 ? (
                <p className="py-8 text-center text-xs text-ig-mutedDark">
                  No other users found yet.
                </p>
              ) : (
                chatUsers.map((u) => {
                  const isSent = sentUserIds.has(u.id);
                  return (
                    <div key={u.id} className="flex items-center justify-between py-1.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          src={u.avatar_url}
                          username={u.username}
                          disableStoryClick
                          size="sm"
                        />
                        <div className="min-w-0 text-xs">
                          <p className="font-bold truncate">{u.username}</p>
                          <p className="text-ig-mutedDark truncate">{u.full_name}</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isSent || sendingToId === u.id}
                        onClick={() => handleSendReelToUser(u)}
                        className={`px-4 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 ${
                          isSent
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'ig-primary-btn'
                        }`}
                      >
                        {isSent ? (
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
        </div>
      )}

      <CommentsModal
        reel={activeCommentReel}
        onClose={() => setActiveCommentReel(null)}
        onCommentCountChange={(reelId, nextCount) => {
          setReels((prev) =>
            prev.map((r) =>
              r.id === reelId ? { ...r, reel_comments: [{ count: nextCount }] } : r
            )
          );
        }}
      />
    </div>
  );
}