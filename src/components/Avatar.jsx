import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Music2, X } from 'lucide-react';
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
  to = null,
  onClick = null,
}) {
  const navigate = useNavigate();
  const audioRef = useRef(null);
  const [storyGroup, setStoryGroup] = useState(null);
  const [storyIndex, setStoryIndex] = useState(0);
  const [checkingStory, setCheckingStory] = useState(false);

  const initial = (username || 'U').charAt(0).toUpperCase();
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  const profileDestination =
    to || (username && username !== 'U' ? `/profile/${username}` : null);

  useEffect(() => {
    if (!storyGroup) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      return;
    }

    const currentStory = storyGroup.stories[storyIndex];
    if (currentStory?.song_url) {
      if (!audioRef.current) audioRef.current = new Audio();
      const audio = audioRef.current;
      audio.src = currentStory.song_url;
      audio.currentTime = Number(currentStory.audio_start) || 0;
      audio.play().catch(() => {});
    } else if (audioRef.current) {
      audioRef.current.pause();
    }

    return () => {
      if (audioRef.current) audioRef.current.pause();
    };
  }, [storyGroup, storyIndex]);

  const closeStory = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setStoryGroup(null);
    setStoryIndex(0);
  };

  const handleSmartClick = async (e) => {
    if (onClick) {
      onClick(e);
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
          .select('*')
          .eq('user_id', targetUserId)
          .gt('created_at', since24h)
          .order('created_at', { ascending: true });

        if (activeStories && activeStories.length > 0) {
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
      // Fallback to profile page if query fails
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

  const wrapped = hasStory ? (
    <div className="p-[2px] rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 inline-flex shrink-0">
      <div className="p-[2px] rounded-full bg-white dark:bg-[#07080c] inline-flex">
        {inner}
      </div>
    </div>
  ) : (
    <div className="inline-flex shrink-0">{inner}</div>
  );

  const activeStory = storyGroup?.stories?.[storyIndex];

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

      {/* Built-in Story Viewer Modal (No external file required) */}
      {storyGroup && activeStory && (
        <div
          onClick={closeStory}
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-2 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[390px] h-[85vh] rounded-3xl overflow-hidden bg-black border border-white/15 flex flex-col justify-between shadow-2xl"
          >
            {/* Top Progress Bars + User Info */}
            <div className="absolute top-0 inset-x-0 z-20 p-3.5 bg-gradient-to-b from-black/80 to-transparent space-y-2.5">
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
                  className="flex items-center gap-2"
                >
                  <span className="text-xs font-bold">
                    @{storyGroup.user.username}
                  </span>
                </Link>

                <button
                  type="button"
                  onClick={closeStory}
                  className="p-1.5 rounded-full bg-black/50 hover:bg-black/75"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {activeStory.song_title && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 text-white text-[11px]">
                  <Music2 className="w-3 h-3 text-pink-400 animate-spin" />
                  <span className="truncate max-w-[230px]">
                    {activeStory.song_title} • {activeStory.song_artist}
                  </span>
                </div>
              )}
            </div>

            {/* Tap Left / Right to switch stories */}
            <div className="relative flex-1 flex items-center justify-center bg-black">
              {activeStory.media_type === 'video' ? (
                <video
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

              <button
                type="button"
                aria-label="Previous story"
                onClick={() => setStoryIndex((i) => Math.max(0, i - 1))}
                className="absolute inset-y-16 left-0 w-1/3"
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
                className="absolute inset-y-16 right-0 w-2/3"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}