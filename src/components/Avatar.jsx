import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import StoryViewerModal from './StoryViewerModal';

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
  const [storyGroup, setStoryGroup] = useState(null);
  const [checkingStory, setCheckingStory] = useState(false);

  const initial = (username || 'U').charAt(0).toUpperCase();
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  const profileDestination =
    to || (username && username !== 'U' ? `/profile/${username}` : null);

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

      {storyGroup && (
        <StoryViewerModal
          group={storyGroup}
          onClose={() => setStoryGroup(null)}
        />
      )}
    </>
  );
}