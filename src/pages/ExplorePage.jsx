import { useEffect, useState } from 'react';
import {
  Film,
  Grid,
  Heart,
  Layers,
  Loader2,
  MessageCircle,
  Search,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Avatar from '../components/Avatar';
import PostCard from '../components/PostCard';
import CommentsModal from '../components/CommentsModal';

export default function ExplorePage() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [followingIds, setFollowingIds] = useState(new Set());

  const [posts, setPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [selectedPost, setSelectedPost] = useState(null);
  const [commentPost, setCommentPost] = useState(null);

  useEffect(() => {
    async function loadExplore() {
      setLoadingPosts(true);
      const [postsRes, followsRes] = await Promise.all([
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
            created_at,
            profiles:user_id (id, username, full_name, avatar_url),
            likes (user_id),
            saved_posts (user_id),
            comments (count)
          `
          )
          .order('created_at', { ascending: false })
          .limit(45),
        user?.id
          ? supabase
              .from('follows')
              .select('following_id')
              .eq('follower_id', user.id)
          : Promise.resolve({ data: [] }),
      ]);

      setPosts(postsRes.data || []);
      setFollowingIds(
        new Set((followsRes.data || []).map((f) => f.following_id))
      );
      setLoadingPosts(false);
    }

    loadExplore();
  }, [user?.id]);

  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setUserResults([]);
      return;
    }

    let cancelled = false;
    setSearchingUsers(true);

    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url')
        .or(`username.ilike.%${clean}%,full_name.ilike.%${clean}%`)
        .limit(15);

      if (!cancelled) {
        setUserResults(data || []);
        setSearchingUsers(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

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

  const handleToggleLike = async (postId, currentlyLiked) => {
    if (!user) return;
    const updateFn = (p) => {
      if (p.id !== postId) return p;
      const nextLikes = currentlyLiked
        ? (p.likes || []).filter((l) => l.user_id !== user.id)
        : [...(p.likes || []), { user_id: user.id }];
      return { ...p, likes: nextLikes };
    };
    setPosts((prev) => prev.map(updateFn));
    if (selectedPost?.id === postId) setSelectedPost((p) => updateFn(p));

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
    const updateFn = (p) => {
      if (p.id !== postId) return p;
      const nextSaved = currentlySaved
        ? (p.saved_posts || []).filter((s) => s.user_id !== user.id)
        : [...(p.saved_posts || []), { user_id: user.id }];
      return { ...p, saved_posts: nextSaved };
    };
    setPosts((prev) => prev.map(updateFn));
    if (selectedPost?.id === postId) setSelectedPost((p) => updateFn(p));

    if (currentlySaved) {
      await supabase
        .from('saved_posts')
        .delete()
        .match({ post_id: postId, user_id: user.id });
    } else {
      await supabase
        .from('saved_posts')
        .insert({ post_id: postId, user_id: user.id });
    }
  };

  const handleDeletePost = async (postId) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setSelectedPost(null);
    await supabase.from('posts').delete().eq('id', postId);
    toast.success('Post deleted');
  };

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 pt-4">
      <div className="relative mb-5">
        <Search className="w-4 h-4 text-ig-mutedDark absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          placeholder="Search people by @username or name..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full pl-10 pr-10 py-2.5 rounded-xl text-sm bg-neutral-100 dark:bg-ig-surface border border-ig-borderLight dark:border-ig-borderDark focus:outline-none focus:border-neutral-500"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-ig-mutedDark hover:text-current"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {query.trim().length > 0 ? (
        <div className="space-y-2">
          {searchingUsers ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-ig-blue" />
            </div>
          ) : userResults.length === 0 ? (
            <p className="py-12 text-center text-sm text-ig-mutedLight dark:text-ig-mutedDark">
              No accounts found for &quot;{query}&quot;
            </p>
          ) : (
            userResults.map((u) => {
              const isMe = u.id === user?.id;
              const isFollowing = followingIds.has(u.id);
              return (
                <div
                  key={u.id}
                  className="p-3 rounded-xl border border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={u.avatar_url}
                      username={u.username}
                      size="md"
                      to={`/profile/${u.username}`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        @{u.username}
                      </p>
                      <p className="text-xs text-ig-mutedLight dark:text-ig-mutedDark truncate">
                        {u.full_name}
                      </p>
                    </div>
                  </div>

                  {!isMe && (
                    <button
                      type="button"
                      onClick={() => handleToggleFollow(u.id)}
                      className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${
                        isFollowing
                          ? 'bg-neutral-200 dark:bg-ig-elevated text-black dark:text-white'
                          : 'bg-ig-blue hover:bg-ig-blueHover text-white'
                      }`}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : loadingPosts ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-ig-blue" />
        </div>
      ) : posts.length === 0 ? (
        <div className="py-20 text-center space-y-2">
          <Grid className="w-10 h-10 mx-auto text-ig-mutedDark" />
          <p className="text-base font-semibold">Explore is empty</p>
          <p className="text-xs text-ig-mutedDark">
            Share photos or search for friends above to get started.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1 sm:gap-2">
          {posts.map((post) => {
            const thumb = post.media_urls?.[0];
            const isVideo = post.media_types?.[0] === 'video';
            const isCarousel = (post.media_urls?.length || 0) > 1;
            const likesCount = post.likes?.length || 0;
            const commentsCount = post.comments?.[0]?.count || 0;

            return (
              <button
                key={post.id}
                type="button"
                onClick={() => setSelectedPost(post)}
                className="relative aspect-square bg-neutral-100 dark:bg-ig-surface overflow-hidden group"
              >
                {isVideo ? (
                  <video
                    src={thumb}
                    muted
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={thumb}
                    alt={post.caption || 'Explore post'}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                )}

                <div className="absolute top-2 right-2 text-white drop-shadow">
                  {isVideo ? (
                    <Film className="w-4 h-4" />
                  ) : isCarousel ? (
                    <Layers className="w-4 h-4" />
                  ) : null}
                </div>

                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 text-white text-xs font-bold">
                  <span className="flex items-center gap-1">
                    <Heart className="w-4 h-4 fill-white" /> {likesCount}
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageCircle className="w-4 h-4 fill-white" />{' '}
                    {commentsCount}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {selectedPost && (
        <div
          onClick={() => setSelectedPost(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[470px] bg-white dark:bg-black rounded-2xl border border-ig-borderLight dark:border-ig-borderDark overflow-hidden my-auto"
          >
            <div className="px-4 py-2.5 border-b border-ig-borderLight dark:border-ig-borderDark flex justify-between items-center">
              <span className="text-xs font-semibold">Explore Post</span>
              <button type="button" onClick={() => setSelectedPost(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <PostCard
              post={selectedPost}
              onToggleLike={handleToggleLike}
              onToggleSave={handleToggleSave}
              onOpenComments={(p) => setCommentPost(p)}
              onDeletePost={handleDeletePost}
            />
          </div>
        </div>
      )}

      <CommentsModal post={commentPost} onClose={() => setCommentPost(null)} />
    </div>
  );
}
