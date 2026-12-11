import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import {
  Eye,
  Heart,
  MessageCircle,
  Music2,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

const SIZE_CLASSES = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-sm',
  md: 'w-11 h-11 text-base',
  lg: 'w-16 h-16 text-xl',
  xl: 'w-20 h-20 md:w-24 md:h-24 text-2xl',
};

export default function Avatar({
  src,
  username = 'U',
  userId = null,
  size = 'md',
  hasStory = false,
  disableStoryClick = false,
  to = null,
  onClick = null,
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const audioRef = useRef(null);

  const [storyGroup, setStoryGroup] = useState(null);
  const [storyIndex, setStoryIndex] = useState(0);
  const [storyProgress, setStoryProgress] = useState(0);
  const [checkingStory, setCheckingStory] = useState(false);

  // Own story Activity / Viewers sheet state
  const [activityOpen, setActivityOpen] = useState(false);
  const [viewersList, setViewersList] = useState([]);
  const [likerIdsSet, setLikerIdsSet] = useState(new Set());
  const [loadingActivity, setLoadingActivity] = useState(false);

  // Other user's story Reply / Comment & Like state
  const [likedStoryIds, setLikedStoryIds] = useState(new Set());
  const [storyReplyText, setStoryReplyText] = useState('');
  const [sendingStoryReply, setSendingStoryReply] = useState(false);

  const initial = (username || 'U').charAt(0).toUpperCase();
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  const profileDestination =
    to || (username && username !== 'U' ? `/profile/${username}` : null);

  const activeStory = storyGroup?.stories?.[storyIndex];
  const isOwnStory = Boolean(activeStory && user?.id && activeStory.user_id === user.id);

  const loadStoryActivity = async (storyId) => {
    if (!storyId) return;
    setLoadingActivity(true);
    try {
      const [{ data: viewsData }, { data: likesData }] = await Promise.all([
        supabase
          .from('story_views')
          .select('viewer_id, created_at, profiles:viewer_id (id, username, full_name, avatar_url)')
          .eq('story_id', storyId),
        supabase
          .from('story_likes')
          .select('user_id, profiles:user_id (id, username, full_name, avatar_url)')
          .eq('story_id', storyId),
      ]);

      const likesSet = new Set((likesData || []).map((l) => l.user_id));
      setLikerIdsSet(likesSet);

      const mergedMap = new Map();
      for (const v of viewsData || []) {
        if (v.viewer_id && v.viewer_id !== user?.id) {
          mergedMap.set(v.viewer_id, {
            id: v.viewer_id,
            username: v.profiles?.username || 'user',
            full_name: v.profiles?.full_name || '',
            avatar_url: v.profiles?.avatar_url || null,
            liked: likesSet.has(v.viewer_id),
          });
        }
      }
      for (const l of likesData || []) {
        if (l.user_id && l.user_id !== user?.id && !mergedMap.has(l.user_id)) {
          mergedMap.set(l.user_id, {
            id: l.user_id,
            username: l.profiles?.username || 'user',
            full_name: l.profiles?.full_name || '',
            avatar_url: l.profiles?.avatar_url || null,
            liked: true,
          });
        }
      }
      setViewersList(Array.from(mergedMap.values()));
    } catch {
      // ignore
    } finally {
      setLoadingActivity(false);
    }
  };

  const closeStory = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setActivityOpen(false);
    setStoryGroup(null);
    setStoryIndex(0);
    setStoryProgress(0);
    setStoryReplyText('');
  };

  // Fixed-duration timer for Photo Stories + Auto-repeat song within that exact duration + Auto-advance/close
  useEffect(() => {
    if (!storyGroup || !activeStory) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      return;
    }

    setStoryProgress(0);

    if (activeStory.song_url) {
      if (!audioRef.current) audioRef.current = new Audio();
      const audio = audioRef.current;
      audio.src = activeStory.song_url;
      const startAt = Number(activeStory.audio_start) || 0;
      const endAt = Number(activeStory.audio_end) || 30;
      const clipLen = Math.max(5, endAt - startAt);

      audio.currentTime = startAt;
      audio.ontimeupdate = () => {
        // Repeats song seamlessly if photo/video is longer than 30s
        if (audio.currentTime >= startAt + clipLen) {
          audio.currentTime = startAt;
        }
      };
      audio.play().catch(() => {});
    } else if (audioRef.current) {
      audioRef.current.pause();
    }

    if (user?.id && activeStory.id) {
      if (activeStory.user_id === user.id) {
        loadStoryActivity(activeStory.id);
      } else {
        supabase
          .from('story_views')
          .upsert(
            { story_id: activeStory.id, viewer_id: user.id },
            { onConflict: 'story_id,viewer_id' }
          )
          .then(() => {});
      }
    }

    // For Photo stories: run exact fixed timer (e.g. 15s) then advance or close automatically!
    let timerInterval = null;
    if (activeStory.media_type !== 'video') {
      const fixedSec = Math.max(5, Number(activeStory.video_end) || 15);
      const totalMs = fixedSec * 1000;
      const startedAt = Date.now();

      timerInterval = setInterval(() => {
        if (activityOpen) return;
        const elapsed = Date.now() - startedAt;
        const pct = Math.min(100, (elapsed / totalMs) * 100);
        setStoryProgress(pct);

        if (elapsed >= totalMs) {
          clearInterval(timerInterval);
          if (storyIndex + 1 < storyGroup.stories.length) {
            setStoryIndex((i) => i + 1);
          } else {
            closeStory();
          }
        }
      }, 60);
    }

    return () => {
      if (timerInterval) clearInterval(timerInterval);
      if (audioRef.current) audioRef.current.pause();
    };
  }, [storyGroup, storyIndex, activeStory?.id, activityOpen]);

  const handleDeleteOwnStory = async () => {
    if (!activeStory?.id) return;
    const targetId = activeStory.id;
    await supabase.from('stories').delete().eq('id', targetId);
    toast.success('Story deleted');
    const remaining = (storyGroup?.stories || []).filter((s) => s.id !== targetId);
    if (remaining.length === 0) {
      closeStory();
    } else {
      setStoryIndex(0);
      setStoryGroup((prev) => ({ ...prev, stories: remaining }));
    }
  };

  const handleToggleOtherStoryLike = async () => {
    if (!activeStory?.id || !user?.id) return;
    const isLiked = likedStoryIds.has(activeStory.id);

    setLikedStoryIds((prev) => {
      const next = new Set(prev);
      if (isLiked) next.delete(activeStory.id);
      else next.add(activeStory.id);
      return next;
    });

    if (isLiked) {
      await supabase
        .from('story_likes')
        .delete()
        .match({ story_id: activeStory.id, user_id: user.id });
    } else {
      await supabase
        .from('story_likes')
        .insert({ story_id: activeStory.id, user_id: user.id });
      toast.success('Liked story ❤️');
    }
  };

  const handleSendStoryMessage = async (e) => {
    e.preventDefault();
    const clean = storyReplyText.trim();
    if (!clean || !activeStory || !user?.id || sendingStoryReply) return;

    setSendingStoryReply(true);
    setStoryReplyText('');

    const { error } = await supabase.from('messages').insert({
      sender_id: user.id,
      receiver_id: activeStory.user_id,
      content: `Replied to your story: ${clean}`,
    });

    if (error) {
      toast.error('Could not send reply.');
    } else {
      toast.success(`Sent to @${storyGroup.user.username}`);
    }
    setSendingStoryReply(false);
  };

  const handleSmartClick = async (e) => {
    if (onClick) {
      onClick(e);
      return;
    }

    if (disableStoryClick) {
      if (profileDestination) {
        e.preventDefault();
        navigate(profileDestination);
      }
      return;
    }

    if (!userId && !profileDestination) return;

    e.preventDefault();
    e.stopPropagation();

    if (checkingStory) return;
    setCheckingStory(true);

    try {
      let targetUserId = userId;
      let targetProfile = { id: userId, username, avatar_url: src };

      if (!targetUserId && username && username !== 'U') {
        const { data: prof } = await supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url')
          .eq('username', username)
          .maybeSingle();

        if (prof) {
          targetUserId = prof.id;
          targetProfile = prof;
        }
      }

      if (targetUserId) {
        const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { data: activeStories } = await supabase
          .from('stories')
          .select('*, story_likes(user_id), story_views(viewer_id)')
          .eq('user_id', targetUserId)
          .gt('created_at', since24h)
          .order('created_at', { ascending: true });

        if (activeStories && activeStories.length > 0) {
          const initialLikes = new Set(
            activeStories
              .filter((s) => (s.story_likes || []).some((l) => l.user_id === user?.id))
              .map((s) => s.id)
          );
          setLikedStoryIds(initialLikes);
          setStoryIndex(0);
          setActivityOpen(false);
          setStoryGroup({
            user: targetProfile,
            stories: activeStories,
          });
          setCheckingStory(false);
          return;
        }
      }
    } catch {
      // Fallback to profile
    }

    setCheckingStory(false);
    if (profileDestination) {
      navigate(profileDestination);
    }
  };

  const inner = src ? (
    <img
      src={src}
      alt={username}
      className={`${sizeClass} rounded-full object-cover bg-neutral-200 dark:bg-neutral-800`}
    />
  ) : (
    <div
      className={`${sizeClass} rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 text-white font-semibold flex items-center justify-center select-none`}
    >
      {initial}
    </div>
  );

  const wrapped =
    hasStory && !disableStoryClick ? (
      <div className="p-[2px] rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 inline-flex shrink-0">
        <div className="p-[2px] rounded-full bg-white dark:bg-[#07080c] inline-flex">
          {inner}
        </div>
      </div>
    ) : (
      <div className="inline-flex shrink-0">{inner}</div>
    );

  const storyModalPortal =
    storyGroup && activeStory && typeof document !== 'undefined'
      ? createPortal(
          <div
            onClick={closeStory}
            style={{ position: 'fixed', inset: 0, zIndex: 9999 }}
            className="bg-black flex items-center justify-center"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-[440px] h-[100dvh] sm:h-[94vh] sm:rounded-3xl overflow-hidden bg-black flex flex-col justify-between shadow-2xl"
            >
              {/* Top Progress Bars + User Header */}
              <div className="absolute top-0 inset-x-0 z-20 p-3.5 bg-gradient-to-b from-black/85 to-transparent space-y-2.5">
                <div className="flex gap-1">
                  {storyGroup.stories.map((s, idx) => {
                    const barWidth =
                      idx < storyIndex
                        ? '100%'
                        : idx === storyIndex
                        ? `${storyProgress}%`
                        : '0%';
                    return (
                      <div
                        key={s.id}
                        className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden"
                      >
                        <div
                          style={{ width: barWidth }}
                          className="h-full bg-white transition-all duration-75"
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-white">
                  <Link
                    to={`/profile/${storyGroup.user.username}`}
                    onClick={closeStory}
                    className="flex items-center gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-full overflow-hidden bg-neutral-800 flex items-center justify-center text-xs font-bold">
                      {storyGroup.user.avatar_url ? (
                        <img
                          src={storyGroup.user.avatar_url}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        (storyGroup.user.username || 'U').charAt(0).toUpperCase()
                      )}
                    </div>
                    <span className="text-sm font-bold">
                      {storyGroup.user.username}
                    </span>
                  </Link>

                  <button
                    type="button"
                    onClick={closeStory}
                    className="p-2 rounded-full bg-black/50 hover:bg-black/75"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {activeStory.song_title && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/55 backdrop-blur-xs text-white text-xs">
                    <Music2 className="w-3.5 h-3.5 text-pink-400 animate-spin" />
                    <span className="truncate max-w-[250px]">
                      {activeStory.song_title} • {activeStory.song_artist}
                    </span>
                  </div>
                )}
              </div>

              {/* Full-Screen Media */}
              <div className="relative flex-1 flex items-center justify-center bg-black">
                {activeStory.media_type === 'video' ? (
                  <video
                    src={activeStory.media_url}
                    autoPlay
                    playsInline
                    muted={Boolean(activeStory.song_url)}
                    onLoadedMetadata={(e) => {
                      if (activeStory.video_start) {
                        e.currentTarget.currentTime = Number(activeStory.video_start);
                      }
                    }}
                    onTimeUpdate={(e) => {
                      const vid = e.currentTarget;
                      if (vid.duration > 0) {
                        setStoryProgress(Math.min(100, (vid.currentTime / vid.duration) * 100));
                      }
                      const end = Number(activeStory.video_end);
                      if (end > 0 && vid.currentTime >= end) {
                        if (storyIndex + 1 < storyGroup.stories.length) {
                          setStoryIndex((i) => i + 1);
                        } else {
                          closeStory();
                        }
                      }
                    }}
                    onEnded={() => {
                      if (storyIndex + 1 < storyGroup.stories.length) {
                        setStoryIndex((i) => i + 1);
                      } else {
                        closeStory();
                      }
                    }}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <img
                    src={activeStory.media_url}
                    alt="Story"
                    className="w-full h-full object-contain"
                  />
                )}

                {activeStory.caption && (
                  <div className="absolute bottom-20 inset-x-4 text-center z-20 pointer-events-none">
                    <span className="inline-block px-3.5 py-1.5 rounded-2xl bg-black/60 text-white text-sm">
                      {activeStory.caption}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  aria-label="Previous story"
                  onClick={() => setStoryIndex((i) => Math.max(0, i - 1))}
                  className="absolute inset-y-20 left-0 w-1/3 z-10"
                />
                <button
                  type="button"
                  aria-label="Next story"
                  onClick={() => {
                    if (storyIndex + 1 < storyGroup.stories.length) {
                      setStoryIndex((i) => i + 1);
                    } else {
                      closeStory();
                    }
                  }}
                  className="absolute inset-y-20 right-0 w-2/3 z-10"
                />
              </div>

              {/* Bottom Controls */}
              {isOwnStory ? (
                <div className="relative z-20 p-3.5 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex items-center justify-between text-white">
                  <button
                    type="button"
                    onClick={() => {
                      loadStoryActivity(activeStory.id);
                      setActivityOpen(true);
                    }}
                    className="ig-tap flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-white/10 hover:bg-white/20"
                  >
                    <Users className="w-4 h-4 text-pink-400" />
                    <div className="text-left">
                      <p className="text-xs font-bold">Activity</p>
                      <p className="text-[10px] text-white/75">
                        {viewersList.length} views • {likerIdsSet.size} likes
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={handleDeleteOwnStory}
                    className="ig-tap p-2.5 rounded-full bg-white/10 hover:bg-ig-red/30 text-ig-red"
                    title="Delete Story"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSendStoryMessage}
                  className="relative z-20 p-3.5 bg-gradient-to-t from-black/95 via-black/70 to-transparent flex items-center gap-2.5 text-white"
                >
                  <div className="flex-1 flex items-center px-4 py-2.5 rounded-full border border-white/35 bg-black/40 backdrop-blur-xs">
                    <input
                      type="text"
                      placeholder="Send message"
                      value={storyReplyText}
                      onChange={(e) => setStoryReplyText(e.target.value)}
                      className="flex-1 bg-transparent text-sm text-white placeholder:text-white/75 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleOtherStoryLike}
                    className="ig-tap p-2"
                    title="Like story"
                  >
                    <Heart
                      className={`w-7 h-7 ${
                        likedStoryIds.has(activeStory.id)
                          ? 'text-ig-red fill-ig-red scale-110'
                          : 'text-white'
                      }`}
                    />
                  </button>

                  <button
                    type="submit"
                    disabled={!storyReplyText.trim() || sendingStoryReply}
                    className="ig-tap p-2 disabled:opacity-60"
                    title="Send comment / reply"
                  >
                    {storyReplyText.trim() ? (
                      <Send className="w-6 h-6 text-ig-blue" />
                    ) : (
                      <MessageCircle className="w-6 h-6 text-white" />
                    )}
                  </button>
                </form>
              )}

              {/* Own Story "Who viewed your story" Bottom Sheet */}
              {isOwnStory && activityOpen && (
                <div
                  onClick={() => setActivityOpen(false)}
                  className="absolute inset-0 z-30 bg-black/70 flex items-end"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-h-[68%] bg-[#161822] text-white rounded-t-3xl border-t border-white/15 p-4 flex flex-col space-y-3"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-white/10">
                      <div className="flex items-center gap-2 text-sm font-bold">
                        <Eye className="w-4 h-4" />
                        <span>{viewersList.length}</span>
                        <span className="text-white/50">•</span>
                        <Heart className="w-4 h-4 text-ig-red fill-ig-red" />
                        <span>{likerIdsSet.size}</span>
                      </div>
                      <button type="button" onClick={() => setActivityOpen(false)}>
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <p className="text-sm font-bold">Who viewed your story</p>

                    <div className="flex-1 overflow-y-auto space-y-3">
                      {loadingActivity ? (
                        <p className="py-6 text-center text-xs text-white/60">Loading...</p>
                      ) : viewersList.length === 0 ? (
                        <p className="py-8 text-center text-xs text-white/60">
                          No viewers yet.
                        </p>
                      ) : (
                        viewersList.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between py-1"
                          >
                            <Link
                              to={`/profile/${v.username}`}
                              onClick={closeStory}
                              className="flex items-center gap-3 min-w-0"
                            >
                              <div className="relative shrink-0">
                                <div className="w-10 h-10 rounded-full overflow-hidden bg-neutral-800 flex items-center justify-center text-sm font-bold">
                                  {v.avatar_url ? (
                                    <img
                                      src={v.avatar_url}
                                      alt=""
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    v.username.charAt(0).toUpperCase()
                                  )}
                                </div>
                                {v.liked && (
                                  <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-ig-red flex items-center justify-center text-[9px] ring-2 ring-[#161822]">
                                    ❤️
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold truncate">
                                  {v.full_name || v.username}
                                </p>
                                <p className="text-xs text-white/60 truncate">
                                  @{v.username}
                                </p>
                              </div>
                            </Link>

                            <Link
                              to={`/direct?user=${v.username}`}
                              onClick={closeStory}
                              className="p-2 rounded-full hover:bg-white/10"
                            >
                              <Send className="w-4 h-4" />
                            </Link>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {onClick ? (
        <button type="button" onClick={onClick} className="ig-tap inline-flex shrink-0">
          {wrapped}
        </button>
      ) : profileDestination || userId ? (
        <Link
          to={profileDestination || '#'}
          onClick={handleSmartClick}
          className="ig-tap inline-flex shrink-0"
        >
          {wrapped}
        </Link>
      ) : (
        wrapped
      )}

      {storyModalPortal}
    </>
  );
}