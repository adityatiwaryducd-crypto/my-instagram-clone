import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  ImagePlus,
  Loader2,
  MessageCircle,
  Music2,
  Plus,
  Send,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';
import Avatar from './Avatar';
import MediaAudioStudio from './MediaAudioStudio';

const STORY_QUICK_EMOJIS = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];

function timeAgoShort(dateStr) {
  const diff = Math.max(1, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  return `${Math.floor(diff / 3600)}h`;
}

export default function StoriesBar() {
  const { user, profile } = useAuth();
  const fileInputRef = useRef(null);
  const viewerVideoRef = useRef(null);
  const viewerAudioRef = useRef(null);
  const commentInputRef = useRef(null);

  const [storyGroups, setStoryGroups] = useState([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [storyFile, setStoryFile] = useState(null);
  const [storyPreview, setStoryPreview] = useState(null);
  const [storyCaption, setStoryCaption] = useState('');
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoStart, setVideoStart] = useState(0);
  const [videoEnd, setVideoEnd] = useState(0);
  const [selectedAudio, setSelectedAudio] = useState(null);
  const [uploading, setUploading] = useState(false);

  const [viewerGroupIdx, setViewerGroupIdx] = useState(null);
  const [viewerItemIdx, setViewerItemIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [muted, setMuted] = useState(false);
  const [floatingEmoji, setFloatingEmoji] = useState('');
  const [bubbleIdx, setBubbleIdx] = useState(0);

  const [commentsDrawerOpen, setCommentsDrawerOpen] = useState(false);
  const [storyComments, setStoryComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyingToComment, setReplyingToComment] = useState(null);
  const [hiddenCommentIds, setHiddenCommentIds] = useState(new Set());
  const [sendingReply, setSendingReply] = useState(false);
  const [activityDrawerOpen, setActivityDrawerOpen] = useState(false);

  // Resilient Story Loader: Never fails even if sub-tables are empty
  const loadStories = useCallback(async () => {
    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data: rawStories, error } = await supabase
      .from('stories')
      .select('*')
      .gt('created_at', cutoffIso)
      .order('created_at', { ascending: true });

    if (error || !rawStories) {
      console.error('Load stories error:', error?.message);
      return;
    }

    if (rawStories.length === 0) {
      setStoryGroups([]);
      return;
    }

    const storyIds = rawStories.map((s) => s.id);
    const ownerIds = Array.from(new Set(rawStories.map((s) => s.user_id)));

    const [profilesRes, likesRes, viewsRes, commentsRes] = await Promise.allSettled([
      supabase.from('profiles').select('id, username, full_name, avatar_url').in('id', ownerIds),
      supabase.from('story_likes').select('*').in('story_id', storyIds),
      supabase.from('story_views').select('*').in('story_id', storyIds),
      supabase
        .from('story_comments')
        .select('*')
        .in('story_id', storyIds)
        .order('created_at', { ascending: true }),
    ]);

    const profilesList =
      profilesRes.status === 'fulfilled' && profilesRes.value.data ? profilesRes.value.data : [];
    const likesList =
      likesRes.status === 'fulfilled' && likesRes.value.data ? likesRes.value.data : [];
    const viewsList =
      viewsRes.status === 'fulfilled' && viewsRes.value.data ? viewsRes.value.data : [];
    const commentsList =
      commentsRes.status === 'fulfilled' && commentsRes.value.data ? commentsRes.value.data : [];

    // Fetch any extra profiles for likers/viewers/commenters
    const extraUserIds = Array.from(
      new Set([
        ...likesList.map((l) => l.user_id),
        ...viewsList.map((v) => v.viewer_id),
        ...commentsList.map((c) => c.user_id),
      ])
    ).filter((id) => id && !profilesList.some((p) => p.id === id));

    let extraProfiles = [];
    if (extraUserIds.length > 0) {
      const { data: ep } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url')
        .in('id', extraUserIds);
      extraProfiles = ep || [];
    }

    const profileMap = new Map(
      [...profilesList, ...extraProfiles].map((p) => [p.id, p])
    );

    const groupedMap = new Map();
    for (const item of rawStories) {
      const uid = item.user_id;
      const ownerProf = profileMap.get(uid) || { id: uid, username: 'user' };

      const enrichedItem = {
        ...item,
        profiles: ownerProf,
        story_likes: likesList
          .filter((l) => l.story_id === item.id)
          .map((l) => ({ ...l, profiles: profileMap.get(l.user_id) || { username: 'user' } })),
        story_views: viewsList
          .filter((v) => v.story_id === item.id)
          .map((v) => ({ ...v, profiles: profileMap.get(v.viewer_id) || { username: 'user' } })),
        story_comments: commentsList
          .filter((c) => c.story_id === item.id)
          .map((c) => ({ ...c, profiles: profileMap.get(c.user_id) || { username: 'user' } })),
      };

      if (!groupedMap.has(uid)) {
        groupedMap.set(uid, {
          user: ownerProf,
          items: [],
        });
      }
      groupedMap.get(uid).items.push(enrichedItem);
    }

    const allGroups = Array.from(groupedMap.values());
    allGroups.sort((a, b) => {
      if (a.user.id === user?.id) return -1;
      if (b.user.id === user?.id) return 1;
      return 0;
    });

    setStoryGroups(allGroups);
  }, [user?.id]);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  const handleSelectFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (storyPreview?.url) URL.revokeObjectURL(storyPreview.url);
    const isVid = file.type.startsWith('video/');
    const url = URL.createObjectURL(file);
    setStoryFile(file);
    setStoryPreview({ url, type: isVid ? 'video' : 'image' });
    setVideoStart(0);
    setVideoEnd(0);
    setVideoDuration(0);

    if (isVid) {
      const tempVid = document.createElement('video');
      tempVid.src = url;
      tempVid.onloadedmetadata = () => {
        const dur = Math.max(1, Math.floor(tempVid.duration || 15));
        setVideoDuration(dur);
        setVideoEnd(Math.min(dur, 30));
      };
    }
  };

  const handlePublishStory = async () => {
    if (!storyFile || !user || uploading) return;
    setUploading(true);
    try {
      let publicUrl = '';
      try {
        const res = await uploadMediaToBucket('stories', user.id, storyFile);
        publicUrl = res.publicUrl;
      } catch {
        const fallback = await uploadMediaToBucket('posts', user.id, storyFile);
        publicUrl = fallback.publicUrl;
      }

      let finalSongUrl = selectedAudio?.previewUrl || null;
      if (selectedAudio?.localFile) {
        try {
          const audRes = await uploadMediaToBucket('audio', user.id, selectedAudio.localFile);
          finalSongUrl = audRes.publicUrl;
        } catch {
          const audFallback = await uploadMediaToBucket('posts', user.id, selectedAudio.localFile);
          finalSongUrl = audFallback.publicUrl;
        }
      }

      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const { error } = await supabase.from('stories').insert({
        user_id: user.id,
        media_url: publicUrl,
        media_type: storyPreview?.type || 'image',
        caption: storyCaption.trim() || null,
        song_title: selectedAudio?.title || null,
        song_artist: selectedAudio?.artist || null,
        song_url: finalSongUrl,
        song_cover: selectedAudio?.cover || null,
        audio_start: selectedAudio ? Number(selectedAudio.start || 0) : 0,
        audio_end: selectedAudio ? Number(selectedAudio.end || selectedAudio.duration || 30) : null,
        video_start: storyPreview?.type === 'video' ? Number(videoStart || 0) : 0,
        video_end:
          storyPreview?.type === 'video' && videoEnd > 0 ? Number(videoEnd) : null,
        expires_at: expiresAt,
      });

      if (error) throw error;

      toast.success('Story added! Tap your story to view.');
      setUploadOpen(false);
      setStoryFile(null);
      setStoryPreview(null);
      setStoryCaption('');
      setSelectedAudio(null);
      await loadStories();
    } catch (err) {
      toast.error(err.message || 'Could not upload story.');
    } finally {
      setUploading(false);
    }
  };

  const activeGroup = viewerGroupIdx !== null ? storyGroups[viewerGroupIdx] : null;
  const activeStory = activeGroup?.items?.[viewerItemIdx] || null;
  const isOwnActiveStory = Boolean(activeStory && activeStory.user_id === user?.id);

  useEffect(() => {
    if (!activeStory) return;
    setBubbleIdx(0);
    setReplyingToComment(null);
    const initialComments = [...(activeStory.story_comments || [])].sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at)
    );
    setStoryComments(initialComments);
  }, [activeStory?.id]);

  const visibleFloatingBubbles = storyComments.filter(
    (c) => !hiddenCommentIds.has(c.id) && !c.parent_id
  );

  useEffect(() => {
    if (
      !activeStory ||
      visibleFloatingBubbles.length <= 1 ||
      commentsDrawerOpen ||
      activityDrawerOpen
    ) {
      return;
    }
    const rotTimer = setInterval(() => {
      setBubbleIdx((prev) => (prev + 1) % visibleFloatingBubbles.length);
    }, 2800);
    return () => clearInterval(rotTimer);
  }, [activeStory?.id, visibleFloatingBubbles.length, commentsDrawerOpen, activityDrawerOpen]);

  useEffect(() => {
    if (!activeStory || !user?.id || activeStory.user_id === user.id) return;
    const alreadyViewed = (activeStory.story_views || []).some(
      (v) => v.viewer_id === user.id
    );
    if (alreadyViewed) return;

    setStoryGroups((prev) =>
      prev.map((g, gIdx) => {
        if (gIdx !== viewerGroupIdx) return g;
        return {
          ...g,
          items: g.items.map((item, iIdx) => {
            if (iIdx !== viewerItemIdx) return item;
            return {
              ...item,
              story_views: [
                ...(item.story_views || []),
                {
                  viewer_id: user.id,
                  created_at: new Date().toISOString(),
                  profiles: {
                    id: user.id,
                    username: profile?.username || 'user',
                    full_name: profile?.full_name || '',
                    avatar_url: profile?.avatar_url || null,
                  },
                },
              ],
            };
          }),
        };
      })
    );

    supabase
      .from('story_views')
      .upsert(
        { story_id: activeStory.id, viewer_id: user.id },
        { onConflict: 'story_id,viewer_id', ignoreDuplicates: true }
      )
      .then(() => {});
  }, [activeStory, user?.id, profile, viewerGroupIdx, viewerItemIdx]);

  const stopViewerAudio = () => {
    if (viewerAudioRef.current) {
      viewerAudioRef.current.pause();
    }
  };

  const closeViewer = () => {
    stopViewerAudio();
    setCommentsDrawerOpen(false);
    setActivityDrawerOpen(false);
    setReplyingToComment(null);
    setViewerGroupIdx(null);
    setViewerItemIdx(0);
    setProgress(0);
  };

  const goNextStory = useCallback(() => {
    if (!activeGroup) return;
    stopViewerAudio();
    setCommentsDrawerOpen(false);
    setActivityDrawerOpen(false);
    if (viewerItemIdx < activeGroup.items.length - 1) {
      setViewerItemIdx((i) => i + 1);
      setProgress(0);
    } else if (viewerGroupIdx < storyGroups.length - 1) {
      setViewerGroupIdx((g) => g + 1);
      setViewerItemIdx(0);
      setProgress(0);
    } else {
      closeViewer();
    }
  }, [activeGroup, viewerItemIdx, viewerGroupIdx, storyGroups.length]);

  const goPrevStory = () => {
    if (!activeGroup) return;
    stopViewerAudio();
    setCommentsDrawerOpen(false);
    setActivityDrawerOpen(false);
    if (viewerItemIdx > 0) {
      setViewerItemIdx((i) => i - 1);
      setProgress(0);
    } else if (viewerGroupIdx > 0) {
      const prevGroup = storyGroups[viewerGroupIdx - 1];
      setViewerGroupIdx((g) => g - 1);
      setViewerItemIdx(Math.max(0, prevGroup.items.length - 1));
      setProgress(0);
    }
  };

  useEffect(() => {
    stopViewerAudio();
    if (!activeStory) return;

    if (activeStory.song_url) {
      if (!viewerAudioRef.current) viewerAudioRef.current = new Audio();
      const aud = viewerAudioRef.current;
      const startAt = Number(activeStory.audio_start) || 0;
      const endAt = Number(activeStory.audio_end) || 30;
      aud.src = activeStory.song_url;
      aud.muted = muted;
      aud.currentTime = startAt;
      aud.ontimeupdate = () => {
        if (aud.currentTime >= endAt) aud.currentTime = startAt;
      };
      aud.play().catch(() => {});
    }

    return () => stopViewerAudio();
  }, [activeStory]);

  useEffect(() => {
    if (viewerAudioRef.current) viewerAudioRef.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    if (!activeStory || commentsDrawerOpen || activityDrawerOpen) return;
    const clipSec =
      activeStory.media_type === 'video'
        ? Math.max(3, (Number(activeStory.video_end) || 12) - (Number(activeStory.video_start) || 0))
        : 6;
    const durationMs = clipSec * 1000;
    const stepMs = 50;
    const increment = (stepMs / durationMs) * 100;

    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev + increment >= 100) {
          clearInterval(interval);
          goNextStory();
          return 100;
        }
        return prev + increment;
      });
    }, stepMs);

    return () => clearInterval(interval);
  }, [activeStory, commentsDrawerOpen, activityDrawerOpen, goNextStory]);

  const handleToggleStoryLike = async () => {
    if (!activeStory || !user) return;
    const liked = (activeStory.story_likes || []).some((l) => l.user_id === user.id);

    if (!liked) {
      setFloatingEmoji('❤️');
      setTimeout(() => setFloatingEmoji(''), 900);
    }

    setStoryGroups((prev) =>
      prev.map((g, gIdx) => {
        if (gIdx !== viewerGroupIdx) return g;
        return {
          ...g,
          items: g.items.map((item, iIdx) => {
            if (iIdx !== viewerItemIdx) return item;
            const nextLikes = liked
              ? (item.story_likes || []).filter((l) => l.user_id !== user.id)
              : [
                  ...(item.story_likes || []),
                  {
                    user_id: user.id,
                    created_at: new Date().toISOString(),
                    profiles: {
                      id: user.id,
                      username: profile?.username || 'user',
                      full_name: profile?.full_name || '',
                      avatar_url: profile?.avatar_url || null,
                    },
                  },
                ];
            return { ...item, story_likes: nextLikes };
          }),
        };
      })
    );

    if (liked) {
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

  const handleSendStoryComment = async (textToSend, isReaction = false) => {
    const clean = textToSend.trim();
    if (!clean || !activeStory || !user || sendingReply) return;

    if (isReaction) {
      setFloatingEmoji(clean);
      setTimeout(() => setFloatingEmoji(''), 900);
    }

    setSendingReply(true);
    const { data, error } = await supabase
      .from('story_comments')
      .insert({
        story_id: activeStory.id,
        user_id: user.id,
        parent_id: replyingToComment?.parentId || null,
        content: clean,
        is_reaction: isReaction,
      })
      .select('*')
      .single();

    if (!error && data) {
      const enrichedComment = {
        ...data,
        profiles: {
          id: user.id,
          username: profile?.username || 'user',
          full_name: profile?.full_name || '',
          avatar_url: profile?.avatar_url || null,
        },
      };

      setStoryComments((prev) => [...prev, enrichedComment]);
      setStoryGroups((prev) =>
        prev.map((g, gIdx) => {
          if (gIdx !== viewerGroupIdx) return g;
          return {
            ...g,
            items: g.items.map((item, iIdx) => {
              if (iIdx !== viewerItemIdx) return item;
              return {
                ...item,
                story_comments: [...(item.story_comments || []), enrichedComment],
              };
            }),
          };
        })
      );
      setReplyText('');
      setReplyingToComment(null);
      if (!isReaction) {
        toast.success('Comment added to story!');
      }
    } else if (error) {
      toast.error(error.message || 'Could not add comment.');
    }
    setSendingReply(false);
  };

  const openStoryCommentsSheet = async () => {
    if (!activeStory) return;
    setActivityDrawerOpen(false);
    setCommentsDrawerOpen(true);
    setLoadingComments(true);
    const { data } = await supabase
      .from('story_comments')
      .select('*')
      .eq('story_id', activeStory.id)
      .order('created_at', { ascending: true });

    const list = data || [];
    const uids = Array.from(new Set(list.map((c) => c.user_id)));
    const { data: profs } = uids.length
      ? await supabase.from('profiles').select('id, username, full_name, avatar_url').in('id', uids)
      : { data: [] };
    const pMap = new Map((profs || []).map((p) => [p.id, p]));

    setStoryComments(
      list.map((c) => ({ ...c, profiles: pMap.get(c.user_id) || { username: 'user' } }))
    );
    setLoadingComments(false);
  };

  const openActivitySheet = async () => {
    setCommentsDrawerOpen(false);
    setActivityDrawerOpen(true);
    await loadStories();
  };

  const handleDeleteStory = async (storyId) => {
    const { error } = await supabase.from('stories').delete().eq('id', storyId);
    if (!error) {
      toast.success('Story deleted');
      closeViewer();
      loadStories();
    }
  };

  const myStoryGroupIndex = storyGroups.findIndex((g) => g.user.id === user?.id);
  const myStoryGroup = myStoryGroupIndex !== -1 ? storyGroups[myStoryGroupIndex] : null;
  const otherGroups = storyGroups.filter((g) => g.user.id !== user?.id);

  const isStoryLiked = (activeStory?.story_likes || []).some((l) => l.user_id === user?.id);
  const storyLikesList = activeStory?.story_likes || [];
  const storyLikeCount = storyLikesList.length;

  const likedUserIdSet = new Set(storyLikesList.map((l) => l.user_id));
  const mergedViewersMap = new Map();
  for (const v of activeStory?.story_views || []) {
    if (v.viewer_id !== activeStory?.user_id) {
      mergedViewersMap.set(v.viewer_id, {
        id: v.viewer_id,
        profile: v.profiles || { username: 'user' },
        liked: likedUserIdSet.has(v.viewer_id),
      });
    }
  }
  for (const l of storyLikesList) {
    if (l.user_id !== activeStory?.user_id && !mergedViewersMap.has(l.user_id)) {
      mergedViewersMap.set(l.user_id, {
        id: l.user_id,
        profile: l.profiles || { username: 'user' },
        liked: true,
      });
    }
  }
  const mergedViewersList = Array.from(mergedViewersMap.values());

  const currentFloatingBubble =
    visibleFloatingBubbles.length > 0
      ? visibleFloatingBubbles[bubbleIdx % visibleFloatingBubbles.length]
      : null;

  const rootStoryComments = storyComments.filter(
    (c) => !c.parent_id && !hiddenCommentIds.has(c.id)
  );
  const storyRepliesMap = new Map();
  for (const c of storyComments) {
    if (c.parent_id && !hiddenCommentIds.has(c.id)) {
      const arr = storyRepliesMap.get(c.parent_id) || [];
      arr.push(c);
      storyRepliesMap.set(c.parent_id, arr);
    }
  }

  return (
    <>
      <section className="flex items-center gap-3.5 overflow-x-auto no-scrollbar px-3.5 sm:px-0 pb-4 mb-3 border-b border-ig-borderLight dark:border-white/10">
        {/* Your Story Circle: Orange-Red Gradient Ring ONLY when myStoryGroup exists */}
        <div className="flex flex-col items-center gap-1 shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (myStoryGroup) {
                  setViewerGroupIdx(myStoryGroupIndex);
                  setViewerItemIdx(0);
                } else {
                  setUploadOpen(true);
                }
              }}
              className={`ig-tap rounded-full block ${
                myStoryGroup
                  ? 'p-[2.5px] bg-gradient-to-tr from-amber-400 via-orange-500 to-pink-600 shadow-[0_0_12px_rgba(249,115,22,0.45)]'
                  : ''
              }`}
            >
              <div className={myStoryGroup ? 'p-[2px] rounded-full bg-white dark:bg-[#07080c]' : ''}>
                <Avatar src={profile?.avatar_url} username={profile?.username} size="lg" />
              </div>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setUploadOpen(true);
              }}
              title="Add to story"
              className="ig-tap absolute bottom-0 right-0 w-5 h-5 rounded-full bg-ig-blue text-white border-2 border-white dark:border-black flex items-center justify-center z-10"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </button>
          </div>
          <span className="text-[11px] text-ig-mutedLight dark:text-ig-mutedDark max-w-[68px] truncate">
            Your story
          </span>
        </div>

        {/* Active Stories of Other Users */}
        {otherGroups.map((group) => {
          const actualIdx = storyGroups.findIndex((g) => g.user.id === group.user.id);
          return (
            <button
              key={group.user.id}
              type="button"
              onClick={() => {
                setViewerGroupIdx(actualIdx);
                setViewerItemIdx(0);
              }}
              className="ig-tap flex flex-col items-center gap-1 shrink-0"
            >
              <div className="p-[2.5px] rounded-full bg-gradient-to-tr from-amber-400 via-orange-500 to-pink-600 shadow-[0_0_12px_rgba(249,115,22,0.45)]">
                <div className="p-[2px] rounded-full bg-white dark:bg-[#07080c]">
                  <Avatar
                    src={group.user.avatar_url}
                    username={group.user.username}
                    size="lg"
                  />
                </div>
              </div>
              <span className="text-[11px] max-w-[68px] truncate">{group.user.username}</span>
            </button>
          );
        })}
      </section>

      {/* Add Story Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 overflow-y-auto">
          <div className="w-full max-w-sm bg-white dark:bg-[#12141f] rounded-3xl border border-ig-borderLight dark:border-white/15 overflow-hidden my-auto shadow-2xl">
            <div className="h-12 px-4 border-b border-ig-borderLight dark:border-white/10 flex items-center justify-between">
              <button type="button" onClick={() => setUploadOpen(false)}>
                <X className="w-5 h-5" />
              </button>
              <span className="text-sm font-semibold">Add to your story</span>
              <span className="w-6" />
            </div>

            <div className="p-4 space-y-3 max-h-[82vh] overflow-y-auto">
              {!storyPreview ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="h-60 rounded-2xl border-2 border-dashed border-ig-borderLight dark:border-white/15 flex flex-col items-center justify-center cursor-pointer hover:border-ig-blue"
                >
                  <ImagePlus className="w-10 h-10 text-ig-blue mb-2" />
                  <p className="text-sm font-medium">Select photo or video</p>
                  <p className="text-xs text-ig-mutedDark mt-1">Crop video & add music</p>
                </div>
              ) : (
                <div className="relative h-64 rounded-2xl bg-black overflow-hidden flex items-center justify-center">
                  {storyPreview.type === 'video' ? (
                    <video
                      src={storyPreview.url}
                      autoPlay
                      loop
                      muted
                      onLoadedMetadata={(e) => {
                        e.currentTarget.currentTime = videoStart;
                      }}
                      onTimeUpdate={(e) => {
                        if (videoEnd > 0 && e.currentTarget.currentTime >= videoEnd) {
                          e.currentTarget.currentTime = videoStart;
                        }
                      }}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <img
                      src={storyPreview.url}
                      alt="Story preview"
                      className="w-full h-full object-contain"
                    />
                  )}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                onChange={handleSelectFile}
                className="hidden"
              />

              {storyPreview && (
                <MediaAudioStudio
                  mediaType={storyPreview.type}
                  videoDuration={videoDuration}
                  videoStart={videoStart}
                  videoEnd={videoEnd}
                  onVideoTrimChange={(s, e) => {
                    setVideoStart(s);
                    setVideoEnd(e);
                  }}
                  selectedAudio={selectedAudio}
                  onAudioChange={setSelectedAudio}
                  maxClipSeconds={30}
                />
              )}

              <input
                type="text"
                maxLength={140}
                placeholder="Add a caption to your story..."
                value={storyCaption}
                onChange={(e) => setStoryCaption(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl text-xs bg-neutral-100 dark:bg-white/5 border border-ig-borderLight dark:border-white/10 focus:outline-none"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="ig-tap flex-1 py-2.5 rounded-xl border border-ig-borderLight dark:border-white/15 text-xs font-semibold"
                >
                  {storyPreview ? 'Change' : 'Choose file'}
                </button>
                <button
                  type="button"
                  disabled={!storyFile || uploading}
                  onClick={handlePublishStory}
                  className="ig-primary-btn flex-1 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
                >
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Share Story'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Story Viewer */}
      {activeGroup && activeStory && (
        <div className="fixed inset-0 z-50 bg-black flex items-center justify-center">
          <div className="relative w-full max-w-[420px] h-[100dvh] sm:h-[92vh] sm:rounded-3xl overflow-hidden bg-neutral-950 flex flex-col justify-between border-0 sm:border border-white/15">
            {/* Top Progress Bars + User Header */}
            <div className="absolute top-0 inset-x-0 z-20 p-3 bg-gradient-to-b from-black/85 to-transparent space-y-2">
              <div className="flex gap-1">
                {activeGroup.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="h-0.5 flex-1 bg-white/30 rounded-full overflow-hidden"
                  >
                    <div
                      className="h-full bg-white transition-all duration-75"
                      style={{
                        width:
                          idx < viewerItemIdx
                            ? '100%'
                            : idx === viewerItemIdx
                            ? `${progress}%`
                            : '0%',
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between text-white">
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar
                    src={activeGroup.user.avatar_url}
                    username={activeGroup.user.username}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold truncate">
                        {activeGroup.user.username}
                      </span>
                      <span className="text-[11px] text-white/70">
                        {timeAgoShort(activeStory.created_at)}
                      </span>
                    </div>
                    {activeStory.song_title && (
                      <p className="text-[10px] text-white/85 flex items-center gap-1 truncate">
                        <Music2 className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {activeStory.song_title} • {activeStory.song_artist}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="ig-tap p-1.5 rounded-full hover:bg-white/15 text-white"
                  >
                    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  {isOwnActiveStory && (
                    <button
                      type="button"
                      onClick={() => handleDeleteStory(activeStory.id)}
                      className="ig-tap p-1.5 rounded-full hover:bg-white/15 text-white"
                      title="Delete story"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeViewer}
                    className="ig-tap p-1.5 rounded-full hover:bg-white/15 text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Center Media + Flying Rising Hearts */}
            <div className="relative w-full h-full flex items-center justify-center">
              {activeStory.media_type === 'video' ? (
                <video
                  ref={viewerVideoRef}
                  key={activeStory.id}
                  src={activeStory.media_url}
                  autoPlay
                  muted={Boolean(activeStory.song_url) || muted}
                  playsInline
                  onLoadedMetadata={(e) => {
                    if (activeStory.video_start) {
                      e.currentTarget.currentTime = Number(activeStory.video_start);
                    }
                  }}
                  onTimeUpdate={(e) => {
                    const end = Number(activeStory.video_end);
                    const start = Number(activeStory.video_start) || 0;
                    if (end > 0 && e.currentTarget.currentTime >= end) {
                      e.currentTarget.currentTime = start;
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

              {isOwnActiveStory && storyLikeCount > 0 && (
                <div className="absolute bottom-28 left-5 z-20 pointer-events-none flex items-center gap-1 animate-bounce">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-pink-500 to-amber-500 flex items-center justify-center shadow-lg">
                    <Heart className="w-5 h-5 text-white fill-white" />
                  </div>
                </div>
              )}

              {floatingEmoji && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                  <span className="text-7xl animate-heart-pop">{floatingEmoji}</span>
                </div>
              )}

              <button
                type="button"
                aria-label="Previous"
                onClick={goPrevStory}
                className="absolute inset-y-20 left-0 w-1/3 z-10"
              />
              <button
                type="button"
                aria-label="Next"
                onClick={goNextStory}
                className="absolute inset-y-20 right-0 w-2/3 z-10"
              />

              <button
                type="button"
                onClick={goPrevStory}
                className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-full bg-black/50 text-white"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={goNextStory}
                className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-full bg-black/50 text-white"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Bottom Controls + Rotating Floating Comment Bubble */}
            <div className="absolute bottom-0 inset-x-0 z-20 p-3.5 bg-gradient-to-t from-black/95 via-black/70 to-transparent text-white space-y-2.5">
              {activeStory.caption && (
                <p className="text-xs text-center text-white/95 px-2">{activeStory.caption}</p>
              )}

              {currentFloatingBubble && (
                <div className="flex items-center justify-start">
                  <button
                    key={currentFloatingBubble.id}
                    type="button"
                    onClick={openStoryCommentsSheet}
                    className="ig-tap flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-900/90 backdrop-blur-md border border-white/15 shadow-lg max-w-[85%] animate-fade-in"
                  >
                    <Avatar
                      src={currentFloatingBubble.profiles?.avatar_url}
                      username={currentFloatingBubble.profiles?.username}
                      size="xs"
                    />
                    <span className="text-xs text-white truncate">
                      {currentFloatingBubble.content}
                    </span>
                    {visibleFloatingBubbles.length > 1 && (
                      <span className="text-[10px] text-white/60 shrink-0">
                        +{(bubbleIdx % visibleFloatingBubbles.length) + 1}/
                        {visibleFloatingBubbles.length}
                      </span>
                    )}
                  </button>
                </div>
              )}

              {isOwnActiveStory ? (
                <div className="flex items-center justify-between pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={openActivitySheet}
                    className="ig-tap flex flex-col items-center gap-1 px-2 py-1"
                  >
                    {mergedViewersList.length > 0 ? (
                      <div className="flex -space-x-2">
                        {mergedViewersList.slice(0, 3).map((v) => (
                          <div
                            key={v.id}
                            className="ring-2 ring-black rounded-full overflow-hidden"
                          >
                            <Avatar
                              src={v.profile?.avatar_url}
                              username={v.profile?.username}
                              size="xs"
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Users className="w-5 h-5 text-white/90" />
                    )}
                    <span className="text-[11px] font-semibold">Activity</span>
                  </button>

                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={openStoryCommentsSheet}
                      className="ig-tap flex flex-col items-center gap-1"
                    >
                      <MessageCircle className="w-5 h-5" />
                      <span className="text-[10px]">
                        Comments ({storyComments.length})
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(window.location.origin);
                        toast.success('Story link copied!');
                      }}
                      className="ig-tap flex flex-col items-center gap-1"
                    >
                      <Send className="w-5 h-5" />
                      <span className="text-[10px]">Send</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteStory(activeStory.id)}
                      className="ig-tap flex flex-col items-center gap-1 text-ig-red"
                    >
                      <Trash2 className="w-5 h-5" />
                      <span className="text-[10px]">Delete</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-1">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendStoryComment(replyText, false);
                    }}
                    className="flex-1 flex items-center gap-2 px-4 py-2.5 rounded-full border border-white/35 bg-black/45 backdrop-blur-md"
                  >
                    <input
                      type="text"
                      placeholder="Send message"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      className="flex-1 bg-transparent text-xs text-white placeholder:text-white/75 focus:outline-none"
                    />
                    {replyText.trim() && (
                      <button
                        type="submit"
                        disabled={sendingReply}
                        className="ig-tap text-ig-blue font-semibold text-xs"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    )}
                  </form>

                  <button
                    type="button"
                    onClick={handleToggleStoryLike}
                    className="ig-tap p-2 rounded-full"
                  >
                    <Heart
                      className={`w-6 h-6 ${
                        isStoryLiked ? 'text-ig-red fill-ig-red' : 'text-white'
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={openStoryCommentsSheet}
                    className="ig-tap relative p-2 rounded-full"
                  >
                    <MessageCircle className="w-6 h-6" />
                    {storyComments.length > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 px-1 rounded-full bg-ig-blue text-[10px] font-bold">
                        {storyComments.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(window.location.origin);
                      toast.success('Link copied!');
                    }}
                    className="ig-tap p-2 rounded-full"
                  >
                    <Send className="w-6 h-6" />
                  </button>
                </div>
              )}
            </div>

            {/* OWN STORY "ACTIVITY" BOTTOM-SHEET */}
            {activityDrawerOpen && (
              <div
                onClick={() => setActivityDrawerOpen(false)}
                className="absolute inset-0 z-30 bg-black/70 flex items-end animate-fade-in"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full h-[68%] bg-[#12141f] text-white rounded-t-3xl border-t border-white/15 flex flex-col overflow-hidden animate-sheet-up"
                >
                  <div className="p-4 border-b border-white/10 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-16 rounded-xl overflow-hidden bg-black border border-white/20">
                        {activeStory.media_type === 'video' ? (
                          <video
                            src={activeStory.media_url}
                            muted
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={activeStory.media_url}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="text-xs space-y-0.5">
                        <p className="font-bold text-sm flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-ig-blue" />
                          <span>{mergedViewersList.length}</span>
                        </p>
                        <p className="text-ig-mutedDark">
                          {storyLikeCount} {storyLikeCount === 1 ? 'like' : 'likes'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDeleteStory(activeStory.id)}
                        className="ig-tap p-2 rounded-full bg-white/10 text-ig-red"
                        title="Delete story"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivityDrawerOpen(false)}
                        className="ig-tap p-2 rounded-full bg-white/10"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    <h4 className="text-xs font-bold text-white/90">
                      Who viewed your story
                    </h4>

                    {mergedViewersList.length === 0 ? (
                      <div className="py-12 text-center space-y-1">
                        <p className="text-xs font-semibold">No views yet</p>
                        <p className="text-[11px] text-ig-mutedDark">
                          Jab koi aapki story dekhega ya like karega, woh yahan dikhega.
                        </p>
                      </div>
                    ) : (
                      mergedViewersList.map((viewer) => (
                        <div
                          key={viewer.id}
                          className="flex items-center justify-between gap-3 py-1.5"
                        >
                          <Link
                            to={`/profile/${viewer.profile?.username}`}
                            onClick={closeViewer}
                            className="flex items-center gap-3 min-w-0 flex-1"
                          >
                            <div className="relative shrink-0">
                              <Avatar
                                src={viewer.profile?.avatar_url}
                                username={viewer.profile?.username}
                                size="sm"
                              />
                              {viewer.liked && (
                                <span
                                  title="Liked your story"
                                  className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-pink-600 ring-2 ring-[#12141f] flex items-center justify-center"
                                >
                                  <Heart className="w-2.5 h-2.5 text-white fill-white" />
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 text-xs">
                              <p className="font-bold truncate">
                                {viewer.profile?.full_name || viewer.profile?.username}
                              </p>
                              <p className="text-[11px] text-ig-mutedDark truncate">
                                @{viewer.profile?.username}
                              </p>
                            </div>
                          </Link>

                          {viewer.liked && (
                            <Heart className="w-4 h-4 text-pink-500 fill-pink-500 shrink-0" />
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STORY COMMENTS BOTTOM-SHEET */}
            {commentsDrawerOpen && (
              <div
                onClick={() => setCommentsDrawerOpen(false)}
                className="absolute inset-0 z-30 bg-black/70 flex items-end animate-fade-in"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full h-[68%] bg-[#12141f] text-white rounded-t-3xl border-t border-white/15 flex flex-col overflow-hidden animate-sheet-up"
                >
                  <div className="pt-2.5 pb-2 px-4 border-b border-white/10 shrink-0">
                    <div className="w-10 h-1 rounded-full bg-white/25 mx-auto mb-2" />
                    <div className="flex items-center justify-between">
                      <span className="w-5" />
                      <span className="text-xs font-bold">Story Comments</span>
                      <button
                        type="button"
                        onClick={() => setCommentsDrawerOpen(false)}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                    {loadingComments ? (
                      <div className="py-10 flex justify-center">
                        <Loader2 className="w-5 h-5 animate-spin text-ig-blue" />
                      </div>
                    ) : rootStoryComments.length === 0 ? (
                      <p className="py-10 text-center text-xs text-ig-mutedDark">
                        No comments yet. Add one below!
                      </p>
                    ) : (
                      rootStoryComments.map((c) => {
                        const replies = storyRepliesMap.get(c.id) || [];
                        return (
                          <div key={c.id} className="space-y-2">
                            <div className="flex items-start gap-2.5 text-xs">
                              <Avatar
                                src={c.profiles?.avatar_url}
                                username={c.profiles?.username}
                                size="sm"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="font-bold">{c.profiles?.username}</p>
                                <p className="mt-0.5 break-words text-sm">{c.content}</p>
                                <div className="flex items-center gap-4 mt-1 text-[11px] font-semibold text-ig-mutedDark">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyingToComment({
                                        parentId: c.id,
                                        username: c.profiles?.username,
                                      });
                                      setReplyText(`@${c.profiles?.username} `);
                                      setTimeout(() => commentInputRef.current?.focus(), 60);
                                    }}
                                    className="hover:text-white"
                                  >
                                    Reply
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setHiddenCommentIds((prev) => new Set(prev).add(c.id))
                                    }
                                    className="hover:text-white"
                                  >
                                    Hide
                                  </button>
                                </div>
                              </div>
                            </div>

                            {replies.length > 0 && (
                              <div className="pl-10 space-y-2">
                                {replies.map((rep) => (
                                  <div key={rep.id} className="flex items-start gap-2 text-xs">
                                    <Avatar
                                      src={rep.profiles?.avatar_url}
                                      username={rep.profiles?.username}
                                      size="xs"
                                    />
                                    <div className="flex-1">
                                      <span className="font-bold mr-1.5">
                                        {rep.profiles?.username}
                                      </span>
                                      <span>{rep.content}</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {replyingToComment && (
                    <div className="px-4 py-1.5 bg-white/10 flex items-center justify-between text-xs text-ig-mutedDark">
                      <span>
                        Replying to{' '}
                        <strong className="text-ig-blue">
                          @{replyingToComment.username}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingToComment(null);
                          setReplyText('');
                        }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="p-3 border-t border-white/10 bg-[#0d0f18] space-y-2.5 shrink-0">
                    <div className="flex items-center justify-between px-1">
                      {STORY_QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            setReplyText((prev) => prev + em);
                            commentInputRef.current?.focus();
                          }}
                          className="ig-tap text-xl leading-none"
                        >
                          {em}
                        </button>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendStoryComment(replyText, false);
                      }}
                      className="flex items-center gap-2.5"
                    >
                      <Avatar src={profile?.avatar_url} username={profile?.username} size="sm" />
                      <div className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/10">
                        <input
                          ref={commentInputRef}
                          type="text"
                          placeholder="Add a comment or @mention friends..."
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                        />
                        {replyText.trim() && (
                          <button
                            type="submit"
                            disabled={sendingReply}
                            className="ig-tap text-ig-blue font-bold text-xs"
                          >
                            Post
                          </button>
                        )}
                      </div>
                    </form>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}