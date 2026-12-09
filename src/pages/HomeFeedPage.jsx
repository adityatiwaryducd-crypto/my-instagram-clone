import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Camera, Loader2, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Avatar from '../components/Avatar';
import StoriesBar from '../components/StoriesBar';
import PostCard from '../components/PostCard';
import CommentsModal from '../components/CommentsModal';

export default function HomeFeedPage() {
  const { user } = useAuth();
  const { openCreateModal, latestCreatedPost } = useOutletContext() || {};

  const [posts, setPosts] = useState([]);
  const [suggestedUsers, setSuggestedUsers] = useState([]);
  const [followingIds, setFollowingIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [activeCommentPost, setActiveCommentPost] = useState(null);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const [postsRes, usersRes, followsRes] = await Promise.all([
        supabase
          .from('posts')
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
            profiles:user_id (id, username, full_name, avatar_url),
            likes (user_id),
            saved_posts (user_id),
            comments (count)
          `
          )
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url')
          .neq('id', user?.id || '')
          .limit(8),
        user?.id
          ? supabase
              .from('follows')
              .select('following_id')
              .eq('follower_id', user.id)
          : Promise.resolve({ data: [] }),
      ]);

      if (postsRes.error) throw postsRes.error;
      setPosts(postsRes.data || []);
      setSuggestedUsers(usersRes.data || []);
      setFollowingIds(
        new Set((followsRes.data || []).map((f) => f.following_id))
      );
    } catch (err) {
      console.error('Feed load error:', err.message);
      toast.error('Could not load feed.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    if (!latestCreatedPost) return;
    setPosts((prev) => {
      if (prev.some((p) => p.id === latestCreatedPost.id)) return prev;
      return [latestCreatedPost, ...prev];
    });
  }, [latestCreatedPost]);

  const handleToggleLike = async (postId, currentlyLiked) => {
    if (!user) return;
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const nextLikes = currentlyLiked
          ? (p.likes || []).filter((l) => l.user_id !== user.id)
          : [...(p.likes || []), { user_id: user.id }];
        return { ...p, likes: nextLikes };
      })
    );

    if (currentlyLiked) {
      await supabase
        .from('likes')
        .delete()
        .match({ post_id: postId, user_id: user.id });
    } else {
      await supabase
        .from('likes')
        .insert({ post_id: postId, user_id: user.id });
    }
  };

  const handleToggleSave = async (postId, currentlySaved) => {
    if (!user) return;
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const nextSaved = currentlySaved
          ? (p.saved_posts || []).filter((s) => s.user_id !== user.id)
          : [...(p.saved_posts || []), { user_id: user.id }];
        return { ...p, saved_posts: nextSaved };
      })
    );

    if (currentlySaved) {
      await supabase
        .from('saved_posts')
        .delete()
        .match({ post_id: postId, user_id: user.id });
      toast.success('Removed from saved');
    } else {
      await supabase
        .from('saved_posts')
        .insert({ post_id: postId, user_id: user.id });
      toast.success('Saved');
    }
  };

  const handleDeletePost = async (postId) => {
    const prev = posts;
    setPosts((p) => p.filter((item) => item.id !== postId));
    const { error } = await supabase.from('posts').delete().eq('id', postId);
    if (error) {
      setPosts(prev);
      toast.error('Could not delete post.');
    } else {
      toast.success('Post deleted');
    }
  };

  const handleCommentCountChange = (postId, nextCount) => {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, comments: [{ count: nextCount }] } : p
      )
    );
  };

  const handleToggleFollow = async (targetId) => {
    if (!user) return;
    const isFollowing = followingIds.has(targetId);
    const next = new Set(followingIds);
    if (isFollowing) next.delete(targetId);
    else next.add(targetId);
    setFollowingIds(next);

    if (isFollowing) {
      await supabase
        .from('follows')
        .delete()
        .match({ follower_id: user.id, following_id: targetId });
    } else {
      await supabase
        .from('follows')
        .insert({
          follower_id: user.id,
          following_id: targetId,
          status: 'accepted',
        });
      toast.success('Following!');
    }
  };

  return (
    <div className="max-w-[470px] mx-auto pt-3 sm:pt-6 px-0 sm:px-4">
      <StoriesBar />

      {suggestedUsers.length > 0 && (
        <section className="mx-3 sm:mx-0 mb-5 p-3.5 rounded-xl border border-ig-borderLight dark:border-ig-borderDark bg-neutral-50 dark:bg-ig-surface">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-ig-mutedDark flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-ig-blue" /> Suggested for
              you
            </span>
          </div>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar">
            {suggestedUsers.map((u) => {
              const isFollowing = followingIds.has(u.id);
              return (
                <div
                  key={u.id}
                  className="w-32 shrink-0 p-3 rounded-lg border border-ig-borderLight dark:border-ig-borderDark bg-white dark:bg-black flex flex-col items-center text-center"
                >
                  <Avatar
                    src={u.avatar_url}
                    username={u.username}
                    size="md"
                    to={`/profile/${u.username}`}
                  />
                  <p className="text-xs font-semibold mt-2 truncate w-full">
                    {u.username}
                  </p>
                  <p className="text-[11px] text-ig-mutedDark truncate w-full mb-2.5">
                    {u.full_name || 'Instagram user'}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleToggleFollow(u.id)}
                    className={`w-full py-1 rounded-md text-xs font-semibold ${
                      isFollowing
                        ? 'bg-neutral-200 dark:bg-ig-elevated text-black dark:text-white'
                        : 'bg-ig-blue hover:bg-ig-blueHover text-white'
                    }`}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {loading ? (
        <div className="py-20 flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-ig-blue" />
          <p className="text-xs text-ig-mutedDark">Loading feed...</p>
        </div>
      ) : posts.length === 0 ? (
        <div className="mx-3 sm:mx-0 py-16 px-6 rounded-2xl border border-ig-borderLight dark:border-ig-borderDark text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-full border-2 border-black dark:border-white flex items-center justify-center">
            <Camera className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-bold">Share Photos & Videos</h2>
          <p className="text-xs text-ig-mutedDark max-w-xs mx-auto">
            When you share photos or videos, they will appear right here on your
            feed.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-2 px-4 py-2 rounded-lg bg-ig-blue hover:bg-ig-blueHover text-white text-xs font-semibold"
          >
            Share your first post
          </button>
        </div>
      ) : (
        <div>
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onToggleLike={handleToggleLike}
              onToggleSave={handleToggleSave}
              onOpenComments={(p) => setActiveCommentPost(p)}
              onDeletePost={handleDeletePost}
              onCommentCountChange={handleCommentCountChange}
            />
          ))}
        </div>
      )}

      <CommentsModal
        post={activeCommentPost}
        onClose={() => setActiveCommentPost(null)}
        onCommentCountChange={handleCommentCountChange}
      />
    </div>
  );
}
