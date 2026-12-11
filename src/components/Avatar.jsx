import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, Heart, Music2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

const SIZE_CLASSES = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-sm',
  md: 'w-11 h-11 text-base',
  lg: 'w-16 h-16 text-xl',
  xl: 'w-20 h-20 md:w-24 md:h-24 text-2xl',
};

const STORY_BUBBLE_EMOJIS = ['❤️', '😍', '🔥', '😂', '👏'];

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
  const videoRef = useRef(null);

  const [storyGroup, setStoryGroup] = useState(null);
  const [storyIndex, setStoryIndex] = useState(0);
  const [checkingStory, setCheckingStory] = useState(false);
  const [likedStoryIds, setLikedStoryIds] = useState(new Set());
  const [floatingBubbles, setFloatingBubbles] = useState([]);

  const initial = (username || 'U').charAt(0).toUpperCase();
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  const profileDestination =
    to || (username && username !== 'U' ? `/profile/${username}` : null);

  const activeStory = storyGroup?.stories?.[storyIndex];

  // Sync Story Audio with Story Video (repeats seamlessly for longer videos)
  useEffect(() => {
    if (!storyGroup || !activeStory) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      return;
    }

    if (activeStory.song_url) {
      if (!audioRef.current) audioRef.current = new Audio();
      const audio = audioRef.current;
      audio.src = activeStory.song_url;
      const startAt = Number(activeStory.audio_start) || 0;
      const endAt = Number(activeStory.audio_end) || 30;
      const clipLen = Math.max(5, endAt - startAt);

      audio.currentTime = startAt;
      audio.ontimeupdate = () => {
        if (audio.currentTime >= startAt + clipLen) {
          audio.currentTime = startAt;
        }
      };
      audio.play().catch(() => {});
    } else if (audioRef.current) {
      audioRef.current.pause();
    }

    // Record story view
    if (user?.id && activeStory.id) {
      supabase
        .from('story_views')
        .upsert(
          { story_id: activeStory.id, viewer_id: user.id },
          { onConflict: 'story_id,viewer_id' }
        )
        .then(() => {});
    }

    return () => {
      if (audioRef.current) audioRef.current.pause();
    };
  }, [storyGroup, storyIndex, activeStory, user?.id]);

  const closeStory = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setStoryGroup(null);
    setStoryIndex(0);
    setFloatingBubbles([]);
  };

  const spawnFloatingBubble = (emoji) => {
    const id = `${Date.now()}-${Math.random()}`;
    const leftOffset = 15 + Math.floor(Math.random() * 70);
    setFloatingBubbles((prev) => [...prev, { id, emoji, left: leftOffset }]);
    setTimeout(() => {
      setFloatingBubbles((prev) => prev.filter((b) => b.id !== id));
    }, 1400);
  };

  const handleStoryLike = async (e) => {
    e.stopPropagation();
    if (!activeStory?.id || !user?.id) return;
    const isLiked = likedStoryIds.has(activeStory.id);
    spawnFloatingBubble('❤️');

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
    }
  };

  const handleSmartClick = async (e) => {
    if (onClick) {
      onClick(e);
      return;
    }

    // If disableStoryClick is set (e.g. Requested/Suggested section), go straight to Profile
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
          setStoryGroup({
            user: targetProfile,
            stories: activeStories,
          });
          setCheckingStory(false);
          return;
        }
      }
    } catch {
      // Fallback to profile page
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

      {/* Full-Screen Story Viewer with Likes, Floating Bubbles & Views */}
      {storyGroup && activeStory && (
        <div
          onClick={closeStory}
          className="fixed inset-0 z-50 bg-black flex items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[430px] h-[100dvh] sm:h-[92vh] sm:rounded-3xl overflow-hidden bg-black flex flex-col justify-between shadow-2xl"
          >
            {/* Top Progress Bars + User Header */}
            <div className="absolute top-0 inset-x-0 z-20 p-3.5 bg-gradient-to-b from-black/85 to-transparent space-y-2.5">
              <div className="flex gap-1">
                {storyGroup.stories.map((s, idx) => (
                  <div
                    key={s.id}
                    className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden"
                  >
                    <div
                      className={`h-full bg-white transition-all ${
                        idx <= storyIndex ? 'w-full' : 'w-0'
                      }`}
                    />
                  </div>
                ))}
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
                    @{storyGroup.user.username}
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
                  ref={videoRef}
                  src={activeStory.media_url}
                  autoPlay
                  playsInline
                  muted={Boolean(activeStory.song_url)}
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

              {/* Floating Reaction Bubbles */}
              <div className="pointer-events-none absolute inset-x-0 bottom-24 h-48 overflow-hidden z-20">
                {floatingBubbles.map((b) => (
                  <span
                    key={b.id}
                    style={{ left: `${b.left}%` }}
                    className="absolute bottom-0 text-3xl animate-bounce"
                  >
                    {b.emoji}
                  </span>
                ))}
              </div>

              {/* Left / Right Tap Areas */}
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

            {/* Bottom Reaction Bubbles + Like Heart + Views Bar */}
            <div className="relative z-20 p-3.5 bg-gradient-to-t from-black/90 via-black/60 to-transparent flex items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-1.5">
                {STORY_BUBBLE_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => spawnFloatingBubble(em)}
                    className="ig-tap w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xs flex items-center justify-center text-lg"
                  >
                    {em}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                {activeStory.user_id === user?.id && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-white/80">
                    <Eye className="w-4 h-4" />
                    {(activeStory.story_views || []).length}
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleStoryLike}
                  className="ig-tap p-2.5 rounded-full bg-white/15 hover:bg-white/25"
                >
                  <Heart
                    className={`w-6 h-6 ${
                      likedStoryIds.has(activeStory.id)
                        ? 'text-ig-red fill-ig-red scale-110'
                        : 'text-white'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}