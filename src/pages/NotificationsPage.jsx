import { useEffect, useState } from 'react';
import { Film, Heart, Loader2, MessageCircle, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Avatar from '../components/Avatar';

function formatShortTime(dateStr) {
  const diff = Math.max(
    1,
    Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  );
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadNotifications() {
      if (!user?.id) return;
      setLoading(true);

      const [{ data: myPosts }, { data: myStories }] = await Promise.all([
        supabase.from('posts').select('id, media_urls').eq('user_id', user.id),
        supabase
          .from('stories')
          .select('id, media_url, media_type')
          .eq('user_id', user.id),
      ]);

      const postIds = (myPosts || []).map((p) => p.id);
      const postThumbMap = new Map(
        (myPosts || []).map((p) => [p.id, p.media_urls?.[0] || ''])
      );

      const storyIds = (myStories || []).map((s) => s.id);
      const storyMap = new Map((myStories || []).map((s) => [s.id, s]));

      const [followsRes, likesRes, commentsRes, storyLikesRes] =
        await Promise.all([
          supabase
            .from('follows')
            .select(
              'id, created_at, follower_id, profiles:follower_id (id, username, avatar_url)'
            )
            .eq('following_id', user.id)
            .order('created_at', { ascending: false })
            .limit(25),
          postIds.length
            ? supabase
                .from('likes')
                .select(
                  'id, post_id, created_at, user_id, profiles:user_id (id, username, avatar_url)'
                )
                .in('post_id', postIds)
                .neq('user_id', user.id)
                .order('created_at', { ascending: false })
                .limit(25)
            : Promise.resolve({ data: [] }),
          postIds.length
            ? supabase
                .from('comments')
                .select(
                  'id, post_id, content, created_at, user_id, profiles:user_id (id, username, avatar_url)'
                )
                .in('post_id', postIds)
                .neq('user_id', user.id)
                .order('created_at', { ascending: false })
                .limit(25)
            : Promise.resolve({ data: [] }),
          storyIds.length
            ? supabase
                .from('story_likes')
                .select(
                  'id, story_id, created_at, user_id, profiles:user_id (id, username, avatar_url)'
                )
                .in('story_id', storyIds)
                .neq('user_id', user.id)
                .order('created_at', { ascending: false })
                .limit(25)
            : Promise.resolve({ data: [] }),
        ]);

      const combined = [
        ...(followsRes.data || []).map((f) => ({
          id: `follow-${f.id}`,
          type: 'follow',
          actor: f.profiles,
          created_at: f.created_at,
          text: 'started following you.',
        })),
        ...(likesRes.data || []).map((l) => ({
          id: `like-${l.id}`,
          type: 'like',
          actor: l.profiles,
          created_at: l.created_at,
          thumb: postThumbMap.get(l.post_id),
          text: 'liked your post.',
        })),
        ...(commentsRes.data || []).map((c) => ({
          id: `comment-${c.id}`,
          type: 'comment',
          actor: c.profiles,
          created_at: c.created_at,
          thumb: postThumbMap.get(c.post_id),
          text: `commented: "${c.content}"`,
        })),
        ...(storyLikesRes.data || []).map((sl) => {
          const st = storyMap.get(sl.story_id);
          return {
            id: `story-like-${sl.id}`,
            type: 'story_like',
            actor: sl.profiles,
            created_at: sl.created_at,
            thumb: st?.media_type === 'image' ? st?.media_url : '',
            isStoryVideo: st?.media_type === 'video',
            text: 'liked your story.',
          };
        }),
      ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

      setItems(combined);
      setLoading(false);
    }

    loadNotifications();
  }, [user?.id]);

  return (
    <div className="max-w-lg mx-auto px-4 pt-5">
      <h1 className="text-xl font-bold mb-4">Notifications</h1>

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-ig-blue" />
        </div>
      ) : items.length === 0 ? (
        <div className="py-20 text-center space-y-2">
          <Heart className="w-10 h-10 mx-auto text-ig-mutedDark" />
          <p className="text-base font-semibold">Activity On Your Account</p>
          <p className="text-xs text-ig-mutedDark">
            When someone likes your post or story, comments, or follows you, it
            shows here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 py-2 border-b border-ig-borderLight/50 dark:border-ig-borderDark/50"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  src={item.actor?.avatar_url}
                  username={item.actor?.username}
                  size="sm"
                  to={`/profile/${item.actor?.username}`}
                />
                <p className="text-xs leading-relaxed break-words">
                  <span className="font-semibold mr-1">
                    {item.actor?.username || 'user'}
                  </span>
                  <span>{item.text}</span>
                  <span className="text-ig-mutedDark ml-1.5">
                    {formatShortTime(item.created_at)}
                  </span>
                </p>
              </div>

              {item.thumb ? (
                <img
                  src={item.thumb}
                  alt=""
                  className="w-10 h-10 rounded-md object-cover shrink-0"
                />
              ) : (
                <span
                  className={`p-2 rounded-full shrink-0 ${
                    item.type === 'story_like'
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-ig-blue/10 text-ig-blue'
                  }`}
                >
                  {item.type === 'follow' ? (
                    <UserPlus className="w-4 h-4" />
                  ) : item.type === 'story_like' ? (
                    item.isStoryVideo ? (
                      <Film className="w-4 h-4" />
                    ) : (
                      <Heart className="w-4 h-4 fill-emerald-500" />
                    )
                  ) : (
                    <MessageCircle className="w-4 h-4" />
                  )}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
