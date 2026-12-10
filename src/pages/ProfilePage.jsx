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
  Heart,
  Loader2,
  MessageCircle,
  Music2,
  Play,
  Search,
  Settings,
  Trash2,
  UserPlus,
  Volume2,
  VolumeX,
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
  const reelSongAudioRef = useRef(null);

  const [targetProfile, setTargetProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [userReels, setUserReels] = useState([]);
  const [savedPosts, setSavedPosts] = useState([]);
  const [hasActiveStory, setHasActiveStory] = useState(false);

  const [followersList, setFollowersList] = useState([]);
  const [followingList, setFollowingList] = useState([]);
  const [myOutgoingMap, setMyOutgoingMap] = useState(new Map());
  const [suggestedUsers, setSuggestedUsers] = useState([]);

  const [activeTab, setActiveTab] = useState('posts'); // 'posts' | 'reels' | 'saved'
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [fullNameInput, setFullNameInput] = useState('');
  const [bioInput, setBioInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Post Detail Modal & Comments
  const [selectedPostId, setSelectedPostId] = useState(null);
  const [commentPost, setCommentPost] = useState(null);

  // Reel Detail Modal & Comments
  const [selectedReelId, setSelectedReelId] = useState(null);
  const [commentReel, setCommentReel] = useState(null);
  const [reelMuted, setReelMuted] = useState(false);

  // Full Fixed Followers / Following View (2 Tabs Only)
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

      const [
        postsRes,
        reelsRes,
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
      setUserReels(reelsRes.data || []);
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

  // Real-time listener on follows so Followers / Following numbers auto-update immediately
  useEffect(() => {
    if (!targetProfile?.id) return;
    const channel = supabase
      .channel(`profile-follows-${targetProfile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'follows' },
        (payload) => {
          const row = payload.new || payload.old;
          if (
            row?.follower_id === targetProfile.id ||
            row?.following_id === targetProfile.id
          ) {
            loadProfileData();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [targetProfile?.id, loadProfileData]);

  // Play attached song when a Reel modal is opened inside Profile
  const selectedReel = userReels.find((r) => r.id === selectedReelId) || null;
  useEffect(() => {
    if (reelSongAudioRef.current) {
      reelSongAudioRef.current.pause();
    }
    if (!selectedReel?.song_url) return;

    if (!reelSongAudioRef.current) reelSongAudioRef.current = new Audio();
    const aud = reelSongAudioRef.current;
    const startAt = Number(selectedReel.audio_start) || 0;
    const endAt = Number(selectedReel.audio_end) || 30;
    aud.src = selectedReel.song_url;
    aud.muted = reelMuted;
    aud.currentTime = startAt;
    aud.ontimeupdate = () => {
      if (aud.currentTime >= endAt) aud.currentTime = startAt;
    };
    aud.play().catch(() => {});

    return () => {
      if (reelSongAudioRef.current) reelSongAudioRef.current.pause();
    };
  }, [selectedReel]);

  useEffect(() => {
    if (reelSongAudioRef.current) reelSongAudioRef.current.muted = reelMuted;
  }, [reelMuted]);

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

  const handleToggleFollowUser = async (
    targetUserId,
    targetUsername = 'user',
    targetUserObj = null
  ) => {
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
      toast(
        currentStatus === 'pending' ? 'Request cancelled' : `Unfollowed @${targetUsername}`
      );
    } else {
      const next = new Map(myOutgoingMap);
      next.set(targetUserId, 'pending');
      setMyOutgoingMap(next);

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
          setFollowersList((prev) => [...prev, { ...data, profiles: myProfile }]);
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

  // Post interactions inside Profile Post Modal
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

  // Reel interactions inside Profile Reel Modal
  const handleToggleLikeReel = async (reelId, currentlyLiked) => {
    if (!user) return;
    setUserReels((prev) =>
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
    setUserReels((prev) => prev.filter((r) => r.id !== reelId));
    setSelectedReelId(null);
    await supabase.from('reels').delete().eq('id', reelId);
    toast.success('Reel deleted');
  };

  const handleReelCommentCountChange = (reelId, nextCount) => {
    setUserReels((prev) =>
      prev.map((r) =>
        r.id === reelId ? { ...r, reel_comments: [{ count: nextCount }] } : r
      )
    );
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
      {/* Top Profile Header */}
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

      {/* Profile Tabs: POSTS | REELS | SAVED */}
      <div className="flex justify-center gap-10 sm:gap-12 border-b border-ig-borderLight dark:border-white/10">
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

        <button
          type="button"
          onClick={() => setActiveTab('reels')}
          className={`ig-tap py-3 flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase border-t-2 -mt-px ${
            activeTab === 'reels'
              ? 'border-black dark:border-white text-black dark:text-white'
              : 'border-transparent text-ig-mutedDark'
          }`}
        >
          <Film className="w-4 h-4" /> Reels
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

      {/* Tab Content: REELS 9:16 Grid OR POSTS / SAVED Square Grid */}
      {activeTab === 'reels' ? (
        userReels.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Film className="w-8 h-8 mx-auto text-ig-mutedDark" />
            <p className="text-xs text-ig-mutedDark">No reels uploaded yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-2">
            {userReels.map((r) => {
              const likeCount = (r.reel_likes || []).length;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedReelId(r.id)}
                  className="ig-tap relative aspect-[9/16] bg-black overflow-hidden rounded-xl group border border-white/10"
                >
                  <video
                    src={r.video_url}
                    muted
                    playsInline
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
                  <Play className="w-4 h-4 text-white fill-white absolute top-2 right-2 drop-shadow" />
                  <div className="absolute bottom-2 left-2 right-2 flex items-center gap-1 text-white text-[11px] font-semibold">
                    <Heart className="w-3.5 h-3.5 fill-white" />
                    <span>{likeCount}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : displayedPosts.length === 0 ? (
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

      {/* Full Interactive Reel Modal in Profile */}
      {selectedReel && (
        <div
          onClick={() => setSelectedReelId(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[400px] h-[84vh] rounded-3xl overflow-hidden bg-black border border-white/15 flex flex-col justify-between shadow-2xl"
          >
            <div className="absolute top-0 inset-x-0 z-20 p-3.5 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between text-white">
              <span className="text-xs font-bold">@{targetProfile.username}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReelMuted((m) => !m)}
                  className="ig-tap p-1.5 rounded-full bg-black/55"
                >
                  {reelMuted ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReelId(null)}
                  className="ig-tap p-1.5 rounded-full bg-black/55"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <video
              src={selectedReel.video_url}
              autoPlay
              loop
              muted={Boolean(selectedReel.song_url) || reelMuted}
              playsInline
              onLoadedMetadata={(e) => {
                if (selectedReel.video_start) {
                  e.currentTarget.currentTime = Number(selectedReel.video_start);
                }
              }}
              onTimeUpdate={(e) => {
                const end = Number(selectedReel.video_end);
                const start = Number(selectedReel.video_start) || 0;
                if (end > 0 && e.currentTarget.currentTime >= end) {
                  e.currentTarget.currentTime = start;
                }
              }}
              className="w-full h-full object-contain"
            />

            {/* Right Action Icons on Profile Reel */}
            <div className="absolute right-3 bottom-20 z-20 flex flex-col items-center gap-4 text-white">
              {(() => {
                const isReelLiked = (selectedReel.reel_likes || []).some(
                  (l) => l.user_id === user?.id
                );
                const rLikeCount = (selectedReel.reel_likes || []).length;
                const rCommentCount = selectedReel.reel_comments?.[0]?.count ?? 0;

                return (
                  <>
                    <button
                      type="button"
                      onClick={() => handleToggleLikeReel(selectedReel.id, isReelLiked)}
                      className="ig-tap flex flex-col items-center gap-1"
                    >
                      <Heart
                        className={`w-7 h-7 ${
                          isReelLiked ? 'text-ig-red fill-ig-red' : ''
                        }`}
                      />
                      <span className="text-xs font-semibold">{rLikeCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCommentReel(selectedReel)}
                      className="ig-tap flex flex-col items-center gap-1"
                    >
                      <MessageCircle className="w-7 h-7" />
                      <span className="text-xs font-semibold">{rCommentCount}</span>
                    </button>

                    {selectedReel.user_id === user?.id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteReel(selectedReel.id)}
                        className="ig-tap p-2 rounded-full bg-black/55 text-ig-red"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="absolute bottom-0 inset-x-0 z-10 p-4 pr-16 bg-gradient-to-t from-black/85 to-transparent text-white space-y-1.5">
              {selectedReel.caption && (
                <p className="text-xs line-clamp-2">{selectedReel.caption}</p>
              )}
              {(selectedReel.song_title || selectedReel.audio_name) && (
                <p className="text-[11px] text-white/80 flex items-center gap-1.5 truncate">
                  <Music2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {selectedReel.song_title
                      ? `${selectedReel.song_title} • ${selectedReel.song_artist}`
                      : selectedReel.audio_name}
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Nested Comments Modal for Profile Posts & Profile Reels */}
      <CommentsModal
        post={commentPost}
        reel={commentReel}
        onClose={() => {
          setCommentPost(null);
          setCommentReel(null);
        }}
        onCommentCountChange={(targetId, nextCount) => {
          if (commentReel) {
            handleReelCommentCountChange(targetId, nextCount);
          } else {
            handleCommentCountChange(targetId, nextCount);
          }
        }}
      />
    </div>
  );
}