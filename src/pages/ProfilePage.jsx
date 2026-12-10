import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  Camera,
  Check,
  Clock,
  Film,
  Grid,
  Loader2,
  MessageCircle,
  Music2,
  Search,
  Settings,
  UserPlus,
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
  const { user, profile: myProfile, refreshProfile } = useAuth();
  const avatarInputRef = useRef(null);
  const swipeStartXRef = useRef(null);

  const [targetProfile, setTargetProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [savedPosts, setSavedPosts] = useState([]);
  const [hasActiveStory, setHasActiveStory] = useState(false);

  const [followersList, setFollowersList] = useState([]);
  const [followingList, setFollowingList] = useState([]);
  const [myOutgoingMap, setMyOutgoingMap] = useState(new Map());
  const [suggestedUsers, setSuggestedUsers] = useState([]);

  const [activeTab, setActiveTab] = useState('posts');
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [fullNameInput, setFullNameInput] = useState('');
  const [bioInput, setBioInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [selectedPostId, setSelectedPostId] = useState(null);
  const [commentPost, setCommentPost] = useState(null);

  const [followSheetTab, setFollowSheetTab] = useState(null);
  const [followSearch, setFollowSearch] = useState('');

  const isOwnProfile =
    !routeUsername ||
    (myProfile?.username && routeUsername.toLowerCase() === myProfile.username.toLowerCase());

  const loadProfileData = useCallback(async () => {
    setLoading(true);
    try {
      let currentProf = null;
      if (isOwnProfile) {
        currentProf = myProfile;
      } else {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .ilike('username', routeUsername)
          .single();
        if (error) throw error;
        currentProf = data;
      }

      if (!currentProf?.id) {
        setLoading(false);
        return;
      }

      setTargetProfile(currentProf);
      setFullNameInput(currentProf.full_name || '');
      setBioInput(currentProf.bio || '');

      const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

      // Fetch follows rows plainly (without fragile FK join names)
      const [
        postsRes,
        followersRes,
        followingRes,
        storiesRes,
        myOutRes,
        otherProfilesRes,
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
          .eq('user_id', currentProf.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('follows')
          .select('id, follower_id, following_id, status, created_at')
          .eq('following_id', currentProf.id),
        supabase
          .from('follows')
          .select('id, follower_id, following_id, status, created_at')
          .eq('follower_id', currentProf.id),
        supabase
          .from('stories')
          .select('id')
          .eq('user_id', currentProf.id)
          .gt('created_at', cutoffIso)
          .limit(1),
        user?.id
          ? supabase
              .from('follows')
              .select('following_id, status')
              .eq('follower_id', user.id)
          : Promise.resolve({ data: [] }),
        supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url')
          .neq('id', user?.id || '')
          .limit(30),
      ]);

      const rawFollowers = followersRes.data || [];
      const rawFollowing = followingRes.data || [];

      // Fetch profile details for all followers & following IDs
      const relatedIds = Array.from(
        new Set([
          ...rawFollowers.map((r) => r.follower_id),
          ...rawFollowing.map((r) => r.following_id),
        ])
      ).filter(Boolean);

      let profileLookup = new Map();
      if (relatedIds.length > 0) {
        const { data: relProfs } = await supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url')
          .in('id', relatedIds);
        profileLookup = new Map((relProfs || []).map((p) => [p.id, p]));
      }

      setFollowersList(
        rawFollowers.map((r) => ({
          ...r,
          profiles: profileLookup.get(r.follower_id) || {
            id: r.follower_id,
            username: 'user',
          },
        }))
      );

      setFollowingList(
        rawFollowing.map((r) => ({
          ...r,
          profiles: profileLookup.get(r.following_id) || {
            id: r.following_id,
            username: 'user',
          },
        }))
      );

      setPosts(postsRes.data || []);
      setHasActiveStory((storiesRes.data || []).length > 0);
      setSuggestedUsers(otherProfilesRes.data || []);

      const outMap = new Map();
      for (const f of myOutRes.data || []) {
        outMap.set(f.following_id, f.status || 'accepted');
      }
      setMyOutgoingMap(outMap);

      if (isOwnProfile && user?.id) {
        const { data: savedData } = await supabase
          .from('saved_posts')
          .select(
            `
            post_id,
            posts (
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
            )
          `
          )
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        setSavedPosts((savedData || []).map((s) => s.posts).filter(Boolean));
      }
    } catch (err) {
      console.error('Profile load error:', err.message);
    } finally {
      setLoading(false);
    }
  }, [isOwnProfile, myProfile, routeUsername, user?.id]);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData]);

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    try {
      toast.loading('Updating profile photo...', { id: 'avatar-up' });
      const { publicUrl } = await uploadMediaToBucket('avatars', user.id, file);
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      toast.success('Profile photo updated!', { id: 'avatar-up' });
    } catch (err) {
      toast.error(err.message || 'Upload failed', { id: 'avatar-up' });
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!user || savingProfile) return;
    setSavingProfile(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: fullNameInput.trim(),
          bio: bioInput.trim(),
        })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      setEditOpen(false);
      toast.success('Profile updated!');
    } catch (err) {
      toast.error(err.message || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleFollowUser = async (targetUserId, targetUsername = 'user', targetUserObj = null) => {
    if (!user || !targetUserId || targetUserId === user.id) return;
    const currentStatus = myOutgoingMap.get(targetUserId);

    if (currentStatus) {
      const next = new Map(myOutgoingMap);
      next.delete(targetUserId);
      setMyOutgoingMap(next);

      if (isOwnProfile) {
        setFollowingList((prev) => prev.filter((f) => f.following_id !== targetUserId));
      } else if (targetProfile?.id === targetUserId) {
        setFollowersList((prev) => prev.filter((f) => f.follower_id !== user.id));
      }

      await supabase
        .from('follows')
        .delete()
        .match({ follower_id: user.id, following_id: targetUserId });
      toast(currentStatus === 'pending' ? 'Request cancelled' : `Unfollowed @${targetUsername}`);
    } else {
      const next = new Map(myOutgoingMap);
      next.set(targetUserId, 'pending');
      setMyOutgoingMap(next);

      // Clean delete + insert (works even without composite unique index)
      await supabase
        .from('follows')
        .delete()
        .match({ follower_id: user.id, following_id: targetUserId });

      const { data, error } = await supabase
        .from('follows')
        .insert({
          follower_id: user.id,
          following_id: targetUserId,
          status: 'pending',
        })
        .select('*')
        .single();

      if (!error && data) {
        const personProf =
          targetUserObj ||
          suggestedUsers.find((u) => u.id === targetUserId) || {
            id: targetUserId,
            username: targetUsername,
          };

        if (isOwnProfile) {
          setFollowingList((prev) =>
            prev.some((f) => f.following_id === targetUserId)
              ? prev
              : [{ ...data, profiles: personProf }, ...prev]
          );
        } else if (targetProfile?.id === targetUserId) {
          setFollowersList((prev) => [
            ...prev,
            { ...data, profiles: myProfile },
          ]);
        }
        toast.success(`Follow request sent to @${targetUsername}!`);
      }
    }
  };

  const handleRemoveFollower = async (followerId) => {
    if (!user || !isOwnProfile) return;
    setFollowersList((prev) => prev.filter((f) => f.follower_id !== followerId));
    await supabase
      .from('follows')
      .delete()
      .match({ follower_id: followerId, following_id: user.id });
    toast.success('Follower removed');
  };

  const handleToggleLikePost = async (postId, currentlyLiked) => {
    if (!user) return;
    const updateList = (list) =>
      list.map((p) => {
        if (p.id !== postId) return p;
        const nextLikes = currentlyLiked
          ? (p.likes || []).filter((l) => l.user_id !== user.id)
          : [...(p.likes || []), { user_id: user.id }];
        return { ...p, likes: nextLikes };
      });
    setPosts(updateList);
    setSavedPosts(updateList);

    if (currentlyLiked) {
      await supabase.from('likes').delete().match({ post_id: postId, user_id: user.id });
    } else {
      await supabase.from('likes').insert({ post_id: postId, user_id: user.id });
    }
  };

  const handleToggleSavePost = async (postId, currentlySaved) => {
    if (!user) return;
    const updateList = (list) =>
      list.map((p) => {
        if (p.id !== postId) return p;
        const nextSaved = currentlySaved
          ? (p.saved_posts || []).filter((s) => s.user_id !== user.id)
          : [...(p.saved_posts || []), { user_id: user.id }];
        return { ...p, saved_posts: nextSaved };
      });
    setPosts(updateList);
    setSavedPosts(updateList);

    if (currentlySaved) {
      await supabase.from('saved_posts').delete().match({ post_id: postId, user_id: user.id });
      toast.success('Removed from saved');
    } else {
      await supabase.from('saved_posts').insert({ post_id: postId, user_id: user.id });
      toast.success('Saved');
    }
  };

  const handleDeletePost = async (postId) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setSavedPosts((prev) => prev.filter((p) => p.id !== postId));
    setSelectedPostId(null);
    await supabase.from('posts').delete().eq('id', postId);
    toast.success('Post deleted');
  };

  const handleCommentCountChange = (postId, nextCount) => {
    const updateList = (list) =>
      list.map((p) => (p.id === postId ? { ...p, comments: [{ count: nextCount }] } : p));
    setPosts(updateList);
    setSavedPosts(updateList);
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
      <div className="py-24 text-center text-sm text-ig-mutedDark">User not found.</div>
    );
  }

  const displayedPosts = activeTab === 'saved' ? savedPosts : posts;
  const selectedPost =
    posts.find((p) => p.id === selectedPostId) ||
    savedPosts.find((p) => p.id === selectedPostId) ||
    null;

  const profileFollowStatus = myOutgoingMap.get(targetProfile.id);

  const rawFollowItems =
    followSheetTab === 'followers' ? followersList : followingList;
  const filteredFollowItems = rawFollowItems.filter((row) => {
    const p = row.profiles || {};
    const q = followSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.username || '').toLowerCase().includes(q) ||
      (p.full_name || '').toLowerCase().includes(q)
    );
  });

  const filteredSuggested = suggestedUsers.filter((u) => {
    if (u.id === targetProfile.id) return false;
    const q = followSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) || (u.full_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-full max-w-2xl mx-auto px-4 pt-5 sm:pt-8">
      <div className="flex items-start gap-5 sm:gap-10 pb-6 border-b border-ig-borderLight dark:border-white/10">
        <div className="relative shrink-0">
          <div
            className={
              hasActiveStory
                ? 'p-[3px] rounded-full bg-gradient-to-tr from-amber-400 via-orange-500 to-pink-600'
                : ''
            }
          >
            <div className={hasActiveStory ? 'p-[2px] rounded-full bg-white dark:bg-[#07080c]' : ''}>
              <Avatar
                src={targetProfile.avatar_url}
                username={targetProfile.username}
                size="xl"
              />
            </div>
          </div>

          {isOwnProfile && (
            <>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                title="Change profile photo"
                className="ig-primary-btn absolute bottom-0 right-0 p-1.5 rounded-full border-2 border-white dark:border-black"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </>
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg sm:text-xl font-bold truncate">
              {targetProfile.username}
            </h1>

            {isOwnProfile ? (
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="ig-tap px-3.5 py-1.5 rounded-xl bg-neutral-100 dark:bg-white/10 hover:bg-neutral-200 dark:hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5"
              >
                <Settings className="w-3.5 h-3.5" /> Edit profile
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleToggleFollowUser(
                      targetProfile.id,
                      targetProfile.username,
                      targetProfile
                    )
                  }
                  className={`px-4 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 ${
                    profileFollowStatus
                      ? 'ig-tap bg-neutral-200 dark:bg-white/10 text-black dark:text-white'
                      : 'ig-primary-btn'
                  }`}
                >
                  {profileFollowStatus === 'accepted' ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Following
                    </>
                  ) : profileFollowStatus === 'pending' ? (
                    <>
                      <Clock className="w-3.5 h-3.5 text-amber-400" /> Requested
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5" /> Follow
                    </>
                  )}
                </button>
                <Link
                  to={`/direct?user=${targetProfile.username}`}
                  className="ig-tap px-3.5 py-1.5 rounded-xl bg-neutral-100 dark:bg-white/10 text-xs font-semibold flex items-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Message
                </Link>
              </div>
            )}
          </div>

          {/* Clickable Stats: Posts | Followers | Following */}
          <div className="flex items-center gap-6 text-xs sm:text-sm">
            <div>
              <span className="font-bold">{posts.length}</span>{' '}
              <span className="text-ig-mutedDark">posts</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setFollowSearch('');
                setFollowSheetTab('followers');
              }}
              className="ig-tap hover:opacity-80 text-left"
            >
              <span className="font-bold">{followersList.length}</span>{' '}
              <span className="text-ig-mutedDark">followers</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFollowSearch('');
                setFollowSheetTab('following');
              }}
              className="ig-tap hover:opacity-80 text-left"
            >
              <span className="font-bold">{followingList.length}</span>{' '}
              <span className="text-ig-mutedDark">following</span>
            </button>
          </div>

          <div className="text-xs sm:text-sm space-y-0.5">
            {targetProfile.full_name && (
              <p className="font-semibold">{targetProfile.full_name}</p>
            )}
            {targetProfile.bio && (
              <p className="text-neutral-600 dark:text-neutral-300 whitespace-pre-line">
                {targetProfile.bio}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Posts / Saved Tabs */}
      <div className="flex justify-center gap-12 border-b border-ig-borderLight dark:border-white/10">
        <button
          type="button"
          onClick={() => setActiveTab('posts')}
          className={`ig-tap py-3 flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase border-t-2 -mt-px ${
            activeTab === 'posts'
              ? 'border-black dark:border-white text-black dark:text-white'
              : 'border-transparent text-ig-mutedDark'
          }`}
        >
          <Grid className="w-4 h-4" /> Posts
        </button>

        {isOwnProfile && (
          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`ig-tap py-3 flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase border-t-2 -mt-px ${
              activeTab === 'saved'
                ? 'border-black dark:border-white text-black dark:text-white'
                : 'border-transparent text-ig-mutedDark'
            }`}
          >
            <Bookmark className="w-4 h-4" /> Saved
          </button>
        )}
      </div>

      {/* Posts Grid */}
      {displayedPosts.length === 0 ? (
        <div className="py-16 text-center text-xs text-ig-mutedDark">
          {activeTab === 'saved' ? 'No saved posts yet.' : 'No posts shared yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1 sm:gap-2 pt-2">
          {displayedPosts.map((p) => {
            const firstUrl = p.media_urls?.[0];
            const isVideo = p.media_types?.[0] === 'video';
            const hasSong = Boolean(p.song_url);

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPostId(p.id)}
                className="ig-tap relative aspect-square bg-neutral-100 dark:bg-[#11131a] overflow-hidden rounded-lg group"
              >
                {isVideo ? (
                  <video src={firstUrl} className="w-full h-full object-cover" muted />
                ) : (
                  <img
                    src={firstUrl}
                    alt=""
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                )}

                {isVideo && (
                  <Film className="w-4 h-4 text-white absolute top-2 right-2 drop-shadow" />
                )}
                {!isVideo && hasSong && (
                  <Music2 className="w-4 h-4 text-white absolute top-2 right-2 drop-shadow" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Full Fixed Followers & Following View (2 Tabs Only) */}
      {followSheetTab && (
        <div
          onTouchStart={(e) => {
            swipeStartXRef.current = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            if (swipeStartXRef.current === null) return;
            const dx = e.changedTouches[0].clientX - swipeStartXRef.current;
            if (dx < -50 && followSheetTab === 'followers') setFollowSheetTab('following');
            if (dx > 50 && followSheetTab === 'following') setFollowSheetTab('followers');
            swipeStartXRef.current = null;
          }}
          className="fixed inset-0 z-50 h-[100dvh] bg-white dark:bg-[#07080c] text-black dark:text-white flex flex-col animate-fade-in"
        >
          <div className="h-14 px-4 border-b border-ig-borderLight dark:border-white/10 ig-glass flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setFollowSheetTab(null)}
                className="ig-tap p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-base font-bold">{targetProfile.username}</span>
            </div>
            <span className="w-6" />
          </div>

          <div className="grid grid-cols-2 border-b border-ig-borderLight dark:border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => setFollowSheetTab('followers')}
              className={`py-3 text-xs sm:text-sm font-bold border-b-2 transition-colors ${
                followSheetTab === 'followers'
                  ? 'border-black dark:border-white text-black dark:text-white'
                  : 'border-transparent text-ig-mutedDark'
              }`}
            >
              {followersList.length} followers
            </button>

            <button
              type="button"
              onClick={() => setFollowSheetTab('following')}
              className={`py-3 text-xs sm:text-sm font-bold border-b-2 transition-colors ${
                followSheetTab === 'following'
                  ? 'border-black dark:border-white text-black dark:text-white'
                  : 'border-transparent text-ig-mutedDark'
              }`}
            >
              {followingList.length} following
            </button>
          </div>

          <div className="flex-1 overflow-y-auto max-w-lg w-full mx-auto px-4 py-3 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-ig-mutedDark absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search"
                value={followSearch}
                onChange={(e) => setFollowSearch(e.target.value)}
                className="w-full pl-10 pr-3 py-2.5 rounded-xl text-xs bg-neutral-100 dark:bg-white/10 focus:outline-none"
              />
            </div>

            {filteredFollowItems.length === 0 ? (
              <p className="py-10 text-center text-xs text-ig-mutedDark">
                {followSheetTab === 'followers'
                  ? 'No followers yet.'
                  : 'Not following anyone yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {filteredFollowItems.map((row) => {
                  const person = row.profiles || {};
                  const outStatus = myOutgoingMap.get(person.id);
                  const isMe = person.id === user?.id;

                  return (
                    <div
                      key={row.id}
                      className="flex items-center justify-between gap-3 py-1"
                    >
                      <Link
                        to={`/profile/${person.username}`}
                        onClick={() => setFollowSheetTab(null)}
                        className="flex items-center gap-3 min-w-0 flex-1"
                      >
                        <Avatar
                          src={person.avatar_url}
                          username={person.username}
                          size="md"
                        />
                        <div className="min-w-0 text-xs">
                          <p className="font-bold truncate">{person.username}</p>
                          <p className="text-ig-mutedDark truncate">
                            {person.full_name || 'Instagram user'}
                          </p>
                        </div>
                      </Link>

                      {!isMe && (
                        <div className="flex items-center gap-2 shrink-0">
                          {followSheetTab === 'followers' && isOwnProfile ? (
                            <>
                              {!outStatus ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleFollowUser(
                                      person.id,
                                      person.username,
                                      person
                                    )
                                  }
                                  className="ig-primary-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold"
                                >
                                  Follow back
                                </button>
                              ) : (
                                <Link
                                  to={`/direct?user=${person.username}`}
                                  onClick={() => setFollowSheetTab(null)}
                                  className="ig-tap px-3.5 py-1.5 rounded-xl bg-neutral-200 dark:bg-white/10 text-xs font-semibold"
                                >
                                  Message
                                </Link>
                              )}

                              <button
                                type="button"
                                onClick={() => handleRemoveFollower(person.id)}
                                className="ig-tap px-3 py-1.5 rounded-xl bg-neutral-200 dark:bg-white/10 text-xs font-semibold text-ig-mutedDark hover:text-ig-red"
                              >
                                Remove
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleFollowUser(
                                  person.id,
                                  person.username,
                                  person
                                )
                              }
                              className={`px-4 py-1.5 rounded-xl text-xs font-semibold ${
                                outStatus
                                  ? 'ig-tap bg-neutral-200 dark:bg-white/10 text-black dark:text-white'
                                  : 'ig-primary-btn'
                              }`}
                            >
                              {outStatus === 'accepted'
                                ? 'Following'
                                : outStatus === 'pending'
                                ? 'Requested'
                                : 'Follow'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {filteredSuggested.length > 0 && (
              <div className="pt-4 border-t border-ig-borderLight dark:border-white/10 space-y-3">
                <h3 className="text-sm font-bold">Suggested for you</h3>
                {filteredSuggested.map((sug) => {
                  const outStatus = myOutgoingMap.get(sug.id);
                  return (
                    <div
                      key={sug.id}
                      className="flex items-center justify-between gap-3 py-1"
                    >
                      <Link
                        to={`/profile/${sug.username}`}
                        onClick={() => setFollowSheetTab(null)}
                        className="flex items-center gap-3 min-w-0 flex-1"
                      >
                        <Avatar
                          src={sug.avatar_url}
                          username={sug.username}
                          size="md"
                        />
                        <div className="min-w-0 text-xs">
                          <p className="font-bold truncate">{sug.username}</p>
                          <p className="text-ig-mutedDark truncate">
                            {sug.full_name || 'Suggested for you'}
                          </p>
                        </div>
                      </Link>

                      <button
                        type="button"
                        onClick={() =>
                          handleToggleFollowUser(sug.id, sug.username, sug)
                        }
                        className={`px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 ${
                          outStatus
                            ? 'ig-tap bg-neutral-200 dark:bg-white/10 text-black dark:text-white'
                            : 'ig-primary-btn'
                        }`}
                      >
                        {outStatus === 'accepted'
                          ? 'Following'
                          : outStatus === 'pending'
                          ? 'Requested'
                          : 'Follow'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#12141f] rounded-3xl border border-ig-borderLight dark:border-white/15 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Edit Profile</h2>
              <button type="button" onClick={() => setEditOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label className="text-xs text-ig-mutedDark block mb-1">Full Name</label>
                <input
                  type="text"
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-neutral-100 dark:bg-white/5 border border-ig-borderLight dark:border-white/10"
                />
              </div>

              <div>
                <label className="text-xs text-ig-mutedDark block mb-1">Bio</label>
                <textarea
                  rows={3}
                  maxLength={160}
                  value={bioInput}
                  onChange={(e) => setBioInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-neutral-100 dark:bg-white/5 border border-ig-borderLight dark:border-white/10 resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="ig-primary-btn w-full py-2.5 rounded-xl text-sm font-semibold"
              >
                {savingProfile ? 'Saving...' : 'Save changes'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Full Interactive Post Modal in Profile */}
      {selectedPost && (
        <div
          onClick={() => setSelectedPostId(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[470px] bg-white dark:bg-[#07080c] rounded-3xl border border-ig-borderLight dark:border-white/15 overflow-hidden my-auto shadow-2xl"
          >
            <div className="h-11 px-4 border-b border-ig-borderLight dark:border-white/10 flex items-center justify-between">
              <span className="text-xs font-bold">Post</span>
              <button
                type="button"
                onClick={() => setSelectedPostId(null)}
                className="ig-tap p-1 rounded-full hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[82vh] overflow-y-auto">
              <PostCard
                post={selectedPost}
                hasActiveStory={hasActiveStory}
                onToggleLike={handleToggleLikePost}
                onToggleSave={handleToggleSavePost}
                onOpenComments={(p) => setCommentPost(p)}
                onDeletePost={handleDeletePost}
              />
            </div>
          </div>
        </div>
      )}

      <CommentsModal
        post={commentPost}
        onClose={() => setCommentPost(null)}
        onCommentCountChange={handleCommentCountChange}
      />
    </div>
  );
}