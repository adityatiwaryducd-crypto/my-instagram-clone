import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Bookmark,
  Camera,
  Film,
  Grid,
  Link as LinkIcon,
  Loader2,
  LogOut,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';
import Avatar from '../components/Avatar';
import PostCard from '../components/PostCard';
import CommentsModal from '../components/CommentsModal';

export default function ProfilePage() {
  const { username: routeUsername } = useParams();
  const { user, profile: myProfile, refreshProfile, signOut } = useAuth();
  const avatarInputRef = useRef(null);

  const [targetProfile, setTargetProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [reels, setReels] = useState([]);
  const [savedPosts, setSavedPosts] = useState([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);

  const [activeTab, setActiveTab] = useState('posts');
  const [loading, setLoading] = useState(true);
  const [selectedPost, setSelectedPost] = useState(null);
  const [commentPost, setCommentPost] = useState(null);

  // Edit Profile Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const isOwnProfile =
    !routeUsername ||
    routeUsername.toLowerCase() === myProfile?.username?.toLowerCase();

  const loadProfileData = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);

    let prof = myProfile;
    if (!isOwnProfile && routeUsername) {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .ilike('username', routeUsername)
        .maybeSingle();
      prof = data;
    }

    if (!prof) {
      setTargetProfile(null);
      setLoading(false);
      return;
    }

    setTargetProfile(prof);

    const [
      postsRes,
      reelsRes,
      followersRes,
      followingRes,
      followCheckRes,
      savedRes,
    ] = await Promise.all([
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
        .eq('user_id', prof.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('reels')
        .select('id, video_url, caption, reel_likes (user_id)')
        .eq('user_id', prof.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('follows')
        .select('id', { count: 'exact', head: true })
        .eq('following_id', prof.id),
      supabase
        .from('follows')
        .select('id', { count: 'exact', head: true })
        .eq('follower_id', prof.id),
      !isOwnProfile
        ? supabase
            .from('follows')
            .select('id')
            .match({ follower_id: user.id, following_id: prof.id })
            .maybeSingle()
        : Promise.resolve({ data: null }),
      isOwnProfile
        ? supabase
            .from('saved_posts')
            .select(
              `
                post_id,
                posts:post_id (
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
                )
              `
            )
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] }),
    ]);

    setPosts(postsRes.data || []);
    setReels(reelsRes.data || []);
    setFollowersCount(followersRes.count || 0);
    setFollowingCount(followingRes.count || 0);
    setIsFollowing(Boolean(followCheckRes.data));
    setSavedPosts((savedRes.data || []).map((s) => s.posts).filter(Boolean));
    setLoading(false);
  }, [user?.id, myProfile, isOwnProfile, routeUsername]);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData]);

  const handleToggleFollow = async () => {
    if (!user || !targetProfile || isOwnProfile) return;
    const next = !isFollowing;
    setIsFollowing(next);
    setFollowersCount((c) => (next ? c + 1 : Math.max(0, c - 1)));

    if (next) {
      await supabase
        .from('follows')
        .insert({
          follower_id: user.id,
          following_id: targetProfile.id,
          status: 'accepted',
        });
      toast.success('Following!');
    } else {
      await supabase
        .from('follows')
        .delete()
        .match({ follower_id: user.id, following_id: targetProfile.id });
    }
  };

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingAvatar(true);
    try {
      let publicUrl = '';
      try {
        const res = await uploadMediaToBucket('avatars', user.id, file);
        publicUrl = res.publicUrl;
      } catch {
        const fallback = await uploadMediaToBucket('posts', user.id, file);
        publicUrl = fallback.publicUrl;
      }

      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', user.id);

      if (error) throw error;
      await refreshProfile?.();
      toast.success('Profile photo updated!');
    } catch (err) {
      toast.error(err.message || 'Could not update profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const openEditModal = () => {
    setEditName(targetProfile?.full_name || '');
    setEditBio(targetProfile?.bio || '');
    setEditWebsite(targetProfile?.website || '');
    setEditOpen(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!user || savingEdit) return;
    setSavingEdit(true);
    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: editName.trim(),
        bio: editBio.trim(),
        website: editWebsite.trim(),
      })
      .eq('id', user.id);

    if (error) {
      toast.error(error.message || 'Failed to update profile.');
    } else {
      await refreshProfile?.();
      toast.success('Profile updated!');
      setEditOpen(false);
    }
    setSavingEdit(false);
  };

  if (loading) {
    return (
      <div className="py-24 flex justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-ig-blue" />
      </div>
    );
  }

  if (!targetProfile) {
    return (
      <div className="py-24 text-center space-y-2">
        <p className="text-lg font-bold">
          Sorry, this page isn&apos;t available.
        </p>
        <Link to="/" className="text-xs text-ig-blue font-semibold">
          Go back to Instagram
        </Link>
      </div>
    );
  }

  const displayedGridPosts = activeTab === 'saved' ? savedPosts : posts;

  return (
    <div className="max-w-3xl mx-auto px-4 pt-6">
      {/* Top Profile Header */}
      <div className="flex items-center gap-6 sm:gap-10 pb-6 border-b border-ig-borderLight dark:border-ig-borderDark">
        <div className="relative shrink-0">
          <Avatar
            src={targetProfile.avatar_url}
            username={targetProfile.username}
            size="xl"
            hasStory
          />
          {isOwnProfile && (
            <>
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                title="Change profile photo"
                className="absolute bottom-0 right-0 p-1.5 rounded-full bg-ig-blue text-white border-2 border-white dark:border-black"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarChange}
                className="hidden"
              />
            </>
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-bold truncate">
              @{targetProfile.username}
            </h1>

            {isOwnProfile ? (
              <>
                <button
                  type="button"
                  onClick={openEditModal}
                  className="px-3.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-ig-elevated text-xs font-semibold hover:opacity-85"
                >
                  Edit profile
                </button>
                <button
                  type="button"
                  onClick={signOut}
                  className="md:hidden p-1.5 rounded-lg bg-neutral-100 dark:bg-ig-elevated text-ig-red"
                  title="Log out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${
                    isFollowing
                      ? 'bg-neutral-200 dark:bg-ig-elevated text-black dark:text-white'
                      : 'bg-ig-blue hover:bg-ig-blueHover text-white'
                  }`}
                >
                  {isFollowing ? 'Following' : 'Follow'}
                </button>
                <Link
                  to={`/direct?user=${targetProfile.username}`}
                  className="px-3.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-ig-elevated text-xs font-semibold"
                >
                  Message
                </Link>
              </>
            )}
          </div>

          {/* Stats */}
          <div className="flex items-center gap-6 text-xs sm:text-sm">
            <span>
              <strong className="font-bold">{posts.length}</strong> posts
            </span>
            <span>
              <strong className="font-bold">{followersCount}</strong> followers
            </span>
            <span>
              <strong className="font-bold">{followingCount}</strong> following
            </span>
          </div>

          {/* Name, Bio, Website */}
          <div className="text-xs space-y-1">
            {targetProfile.full_name && (
              <p className="font-semibold">{targetProfile.full_name}</p>
            )}
            {targetProfile.bio && (
              <p className="whitespace-pre-line text-neutral-700 dark:text-neutral-300">
                {targetProfile.bio}
              </p>
            )}
            {targetProfile.website && (
              <a
                href={
                  targetProfile.website.startsWith('http')
                    ? targetProfile.website
                    : `https://${targetProfile.website}`
                }
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-ig-blue font-semibold hover:underline"
              >
                <LinkIcon className="w-3 h-3" /> {targetProfile.website}
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Profile Tabs */}
      <div className="flex justify-center gap-10 border-b border-ig-borderLight dark:border-ig-borderDark text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab('posts')}
          className={`py-3 flex items-center gap-1.5 border-t-2 -mt-[1px] ${
            activeTab === 'posts'
              ? 'border-black dark:border-white text-current'
              : 'border-transparent text-ig-mutedDark'
          }`}
        >
          <Grid className="w-4 h-4" /> POSTS
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reels')}
          className={`py-3 flex items-center gap-1.5 border-t-2 -mt-[1px] ${
            activeTab === 'reels'
              ? 'border-black dark:border-white text-current'
              : 'border-transparent text-ig-mutedDark'
          }`}
        >
          <Film className="w-4 h-4" /> REELS
        </button>

        {isOwnProfile && (
          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`py-3 flex items-center gap-1.5 border-t-2 -mt-[1px] ${
              activeTab === 'saved'
                ? 'border-black dark:border-white text-current'
                : 'border-transparent text-ig-mutedDark'
            }`}
          >
            <Bookmark className="w-4 h-4" /> SAVED
          </button>
        )}
      </div>

      {/* Tab Content */}
      {activeTab === 'reels' ? (
        reels.length === 0 ? (
          <p className="py-16 text-center text-xs text-ig-mutedDark">
            No reels uploaded yet.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-1 pt-2">
            {reels.map((r) => (
              <Link
                key={r.id}
                to="/reels"
                className="relative aspect-[9/16] bg-black overflow-hidden"
              >
                <video
                  src={r.video_url}
                  muted
                  className="w-full h-full object-cover"
                />
              </Link>
            ))}
          </div>
        )
      ) : displayedGridPosts.length === 0 ? (
        <p className="py-16 text-center text-xs text-ig-mutedDark">
          {activeTab === 'saved'
            ? 'No saved posts yet.'
            : 'No posts shared yet.'}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-1 pt-2">
          {displayedGridPosts.map((post) => {
            const thumb = post.media_urls?.[0];
            const isVideo = post.media_types?.[0] === 'video';
            return (
              <button
                key={post.id}
                type="button"
                onClick={() => setSelectedPost(post)}
                className="relative aspect-square bg-neutral-100 dark:bg-ig-surface overflow-hidden"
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
                    alt=""
                    className="w-full h-full object-cover"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Post Modal */}
      {selectedPost && (
        <div
          onClick={() => setSelectedPost(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[470px] bg-white dark:bg-black rounded-2xl border border-ig-borderDark overflow-hidden my-auto"
          >
            <div className="px-4 py-2 border-b border-ig-borderDark flex justify-between items-center">
              <span className="text-xs font-semibold">Post</span>
              <button type="button" onClick={() => setSelectedPost(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <PostCard
              post={selectedPost}
              onToggleLike={() => {}}
              onToggleSave={() => {}}
              onOpenComments={(p) => setCommentPost(p)}
              onDeletePost={async (id) => {
                await supabase.from('posts').delete().eq('id', id);
                setPosts((prev) => prev.filter((p) => p.id !== id));
                setSelectedPost(null);
                toast.success('Post deleted');
              }}
            />
          </div>
        </div>
      )}

      <CommentsModal post={commentPost} onClose={() => setCommentPost(null)} />

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-sm bg-white dark:bg-ig-surface rounded-2xl border border-ig-borderLight dark:border-ig-borderDark overflow-hidden"
          >
            <div className="h-12 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between">
              <button type="button" onClick={() => setEditOpen(false)}>
                <X className="w-5 h-5" />
              </button>
              <span className="text-sm font-semibold">Edit Profile</span>
              <button
                type="submit"
                disabled={savingEdit}
                className="text-sm font-semibold text-ig-blue"
              >
                {savingEdit ? 'Saving...' : 'Done'}
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-ig-mutedDark">
                  Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-neutral-100 dark:bg-ig-elevated focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-ig-mutedDark">
                  Bio
                </label>
                <textarea
                  rows={3}
                  maxLength={150}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Write something about yourself..."
                  className="w-full px-3 py-2 rounded-lg bg-neutral-100 dark:bg-ig-elevated resize-none focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-ig-mutedDark">
                  Website / Link
                </label>
                <input
                  type="text"
                  value={editWebsite}
                  onChange={(e) => setEditWebsite(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg bg-neutral-100 dark:bg-ig-elevated focus:outline-none"
                />
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
