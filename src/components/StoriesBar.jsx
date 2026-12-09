import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  ImagePlus,
  Loader2,
  MessageCircle,
  Music2,
  Plus,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';
import Avatar from './Avatar';
import MediaAudioStudio from './MediaAudioStudio';

const STORY_REACTIONS = ['❤️', '🔥', '😂', '😍', '👏', '😢'];

function timeAgoShort(dateStr) {
  const diff = Math.max(
    1,
    Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  );
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  return `${Math.floor(diff / 3600)}h`;
}

export default function StoriesBar() {
  const { user, profile } = useAuth();
  const fileInputRef = useRef(null);
  const viewerVideoRef = useRef(null);
  const viewerAudioRef = useRef(null);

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

  // Viewer State
  const [viewerGroupIdx, setViewerGroupIdx] = useState(null);
  const [viewerItemIdx, setViewerItemIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [muted, setMuted] = useState(false);
  const [floatingEmoji, setFloatingEmoji] = useState('');

  // Drawers inside Story Viewer
  const [commentsDrawerOpen, setCommentsDrawerOpen] = useState(false);
  const [viewersDrawerOpen, setViewersDrawerOpen] = useState(false);
  const [storyComments, setStoryComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const loadStories = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('stories')
      .select(
        `
        id,
        user_id,
        media_url,
        media_type,
        caption,
        song_title,
        song_artist,
        song_url,
        song_cover,
        audio_start,
        audio_end,
        video_start,
        video_end,
        created_at,
        expires_at,
        profiles:user_id (id, username, full_name, avatar_url),
        story_likes (
          user_id,
          created_at,
          profiles:user_id (id, username, full_name, avatar_url)
        ),
        story_views (
          viewer_id,
          created_at,
          profiles:viewer_id (id, username, full_name, avatar_url)
        ),
        story_comments (count)
      `
      )
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Load stories error:', error.message);
      return;
    }

    const groupedMap = new Map();
    for (const item of data || []) {
      const uid = item.user_id;
      if (!groupedMap.has(uid)) {
        groupedMap.set(uid, {
          user: item.profiles || { id: uid, username: 'user' },
          items: [],
        });
      }
      groupedMap.get(uid).items.push(item);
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
          const audRes = await uploadMediaToBucket(
            'audio',
            user.id,
            selectedAudio.localFile
          );
          finalSongUrl = audRes.publicUrl;
        } catch {
          const audFallback = await uploadMediaToBucket(
            'posts',
            user.id,
            selectedAudio.localFile
          );
          finalSongUrl = audFallback.publicUrl;
        }
      }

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
        audio_end: selectedAudio
          ? Number(selectedAudio.end || selectedAudio.duration || 30)
          : null,
        video_start:
          storyPreview?.type === 'video' ? Number(videoStart || 0) : 0,
        video_end:
          storyPreview?.type === 'video' && videoEnd > 0
            ? Number(videoEnd)
            : null,
      });

      if (error) throw error;

      toast.success('Story added for 24 hours!');
      setUploadOpen(false);
      setStoryFile(null);
      setStoryPreview(null);
      setStoryCaption('');
      setSelectedAudio(null);
      loadStories();
    } catch (err) {
      toast.error(err.message || 'Could not upload story.');
    } finally {
      setUploading(false);
    }
  };

  const activeGroup =
    viewerGroupIdx !== null ? storyGroups[viewerGroupIdx] : null;
  const activeStory = activeGroup?.items?.[viewerItemIdx] || null;
  const isOwnActiveStory = Boolean(
    activeStory && activeStory.user_id === user?.id
  );

  // Record Story View automatically when watching someone else's story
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
    setViewersDrawerOpen(false);
    setViewerGroupIdx(null);
    setViewerItemIdx(0);
    setProgress(0);
  };

  const goNextStory = useCallback(() => {
    if (!activeGroup) return;
    stopViewerAudio();
    setCommentsDrawerOpen(false);
    setViewersDrawerOpen(false);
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
    setViewersDrawerOpen(false);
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

  // Play trimmed audio when story changes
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

  // Progress bar timer (pauses while Comments or Viewers popup is open)
  useEffect(() => {
    if (!activeStory || commentsDrawerOpen || viewersDrawerOpen) return;
    const clipSec =
      activeStory.media_type === 'video'
        ? Math.max(
            3,
            (Number(activeStory.video_end) || 12) -
              (Number(activeStory.video_start) || 0)
          )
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
  }, [activeStory, commentsDrawerOpen, viewersDrawerOpen, goNextStory]);

  const handleToggleStoryLike = async () => {
    if (!activeStory || !user) return;
    const liked = (activeStory.story_likes || []).some(
      (l) => l.user_id === user.id
    );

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

  const handleSendReactionOrComment = async (
    textToSend,
    isReaction = false
  ) => {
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
        content: clean,
        is_reaction: isReaction,
      })
      .select(
        'id, user_id, content, is_reaction, created_at, profiles:user_id (username, avatar_url)'
      )
      .single();

    if (!error && data) {
      setStoryComments((prev) => [...prev, data]);
      setStoryGroups((prev) =>
        prev.map((g, gIdx) => {
          if (gIdx !== viewerGroupIdx) return g;
          return {
            ...g,
            items: g.items.map((item, iIdx) => {
              if (iIdx !== viewerItemIdx) return item;
              const prevCount = item.story_comments?.[0]?.count ?? 0;
              return { ...item, story_comments: [{ count: prevCount + 1 }] };
            }),
          };
        })
      );
      if (!isReaction) {
        setReplyText('');
        toast.success('Comment sent!');
      }
    }
    setSendingReply(false);
  };

  const openStoryComments = async () => {
    if (!activeStory) return;
    setViewersDrawerOpen(false);
    setCommentsDrawerOpen(true);
    setLoadingComments(true);
    const { data } = await supabase
      .from('story_comments')
      .select(
        'id, user_id, content, is_reaction, created_at, profiles:user_id (username, avatar_url)'
      )
      .eq('story_id', activeStory.id)
      .order('created_at', { ascending: true });
    setStoryComments(data || []);
    setLoadingComments(false);
  };

  const openStoryViewers = async () => {
    setCommentsDrawerOpen(false);
    setViewersDrawerOpen(true);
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

  const myStoryGroupIndex = storyGroups.findIndex(
    (g) => g.user.id === user?.id
  );
  const myStoryGroup =
    myStoryGroupIndex !== -1 ? storyGroups[myStoryGroupIndex] : null;
  const otherGroups = storyGroups.filter((g) => g.user.id !== user?.id);

  const isStoryLiked = (activeStory?.story_likes || []).some(
    (l) => l.user_id === user?.id
  );
  const storyLikesList = activeStory?.story_likes || [];
  const storyLikeCount = storyLikesList.length;
  const storyCommentCount = activeStory?.story_comments?.[0]?.count ?? 0;

  // Combine viewers & likers so anyone who viewed or liked appears cleanly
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
    if (
      l.user_id !== activeStory?.user_id &&
      !mergedViewersMap.has(l.user_id)
    ) {
      mergedViewersMap.set(l.user_id, {
        id: l.user_id,
        profile: l.profiles || { username: 'user' },
        liked: true,
      });
    }
  }
  const mergedViewersList = Array.from(mergedViewersMap.values());

  return (
    <>
      <section className="flex items-center gap-3.5 overflow-x-auto no-scrollbar px-3 sm:px-0 pb-4 mb-3 border-b border-ig-borderLight dark:border-ig-borderDark">
        <div className="flex flex-col items-center gap-1 shrink-0">
          <div className="relative">
            <Avatar
              src={profile?.avatar_url}
              username={profile?.username}
              size="lg"
              hasStory={Boolean(myStoryGroup)}
              onClick={() => {
                if (myStoryGroup) {
                  loadStories();
                  setViewerGroupIdx(myStoryGroupIndex);
                  setViewerItemIdx(0);
                } else {
                  setUploadOpen(true);
                }
              }}
            />
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              title="Add to story"
              className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-ig-blue text-white border-2 border-white dark:border-black flex items-center justify-center"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </button>
          </div>
          <span className="text-[11px] text-ig-mutedLight dark:text-ig-mutedDark max-w-[68px] truncate">
            Your story
          </span>
        </div>

        {otherGroups.map((group) => {
          const actualIdx = storyGroups.findIndex(
            (g) => g.user.id === group.user.id
          );
          return (
            <button
              key={group.user.id}
              type="button"
              onClick={() => {
                setViewerGroupIdx(actualIdx);
                setViewerItemIdx(0);
              }}
              className="flex flex-col items-center gap-1 shrink-0"
            >
              <Avatar
                src={group.user.avatar_url}
                username={group.user.username}
                size="lg"
                hasStory
              />
              <span className="text-[11px] max-w-[68px] truncate">
                {group.user.username}
              </span>
            </button>
          );
        })}
      </section>

      {/* Add Story Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 overflow-y-auto">
          <div className="w-full max-w-sm bg-white dark:bg-ig-surface rounded-2xl border border-ig-borderLight dark:border-ig-borderDark overflow-hidden my-auto">
            <div className="h-12 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between">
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
                  className="h-60 rounded-xl border-2 border-dashed border-ig-borderLight dark:border-ig-borderDark flex flex-col items-center justify-center cursor-pointer hover:border-ig-blue"
                >
                  <ImagePlus className="w-10 h-10 text-ig-blue mb-2" />
                  <p className="text-sm font-medium">Select photo or video</p>
                  <p className="text-xs text-ig-mutedDark mt-1">
                    Crop video & add music
                  </p>
                </div>
              ) : (
                <div className="relative h-64 rounded-xl bg-black overflow-hidden flex items-center justify-center">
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
                        if (
                          videoEnd > 0 &&
                          e.currentTarget.currentTime >= videoEnd
                        ) {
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
                className="w-full px-3 py-2 rounded-lg text-xs bg-neutral-100 dark:bg-ig-elevated border border-ig-borderLight dark:border-ig-borderDark focus:outline-none"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 py-2 rounded-lg border border-ig-borderLight dark:border-ig-borderDark text-xs font-semibold"
                >
                  {storyPreview ? 'Change' : 'Choose file'}
                </button>
                <button
                  type="button"
                  disabled={!storyFile || uploading}
                  onClick={handlePublishStory}
                  className="flex-1 py-2 rounded-lg bg-ig-blue hover:bg-ig-blueHover disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    'Share Story'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Story Viewer */}
      {activeGroup && activeStory && (
        <div className="fixed inset-0 z-50 bg-black flex items-center justify-center">
          <div className="relative w-full max-w-[420px] h-full sm:h-[92vh] sm:rounded-2xl overflow-hidden bg-neutral-950 flex flex-col justify-between">
            {/* Top Progress + User Header */}
            <div className="absolute top-0 inset-x-0 z-20 p-3 bg-gradient-to-b from-black/80 to-transparent space-y-2">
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
                    className="p-1.5 rounded-full hover:bg-white/15 text-white"
                  >
                    {muted ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  {isOwnActiveStory && (
                    <button
                      type="button"
                      onClick={() => handleDeleteStory(activeStory.id)}
                      className="p-1.5 rounded-full hover:bg-white/15 text-white"
                      title="Delete story"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeViewer}
                    className="p-1.5 rounded-full hover:bg-white/15 text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Media Area */}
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
                      e.currentTarget.currentTime = Number(
                        activeStory.video_start
                      );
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

              {floatingEmoji && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                  <span className="text-7xl animate-heart-pop">
                    {floatingEmoji}
                  </span>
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

            {/* Bottom Controls */}
            <div className="absolute bottom-0 inset-x-0 z-20 p-3.5 bg-gradient-to-t from-black/90 via-black/60 to-transparent text-white space-y-2.5">
              {activeStory.caption && (
                <p className="text-xs text-center text-white/95 px-2">
                  {activeStory.caption}
                </p>
              )}

              {isOwnActiveStory ? (
                /* Owner Bottom Bar: WhatsApp-style "Seen by" & Comments Button */
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={openStoryViewers}
                    className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-xs font-semibold transition-colors"
                  >
                    <Eye className="w-4 h-4 text-emerald-400" />
                    <span>Seen by {mergedViewersList.length}</span>
                    {storyLikeCount > 0 && (
                      <span className="inline-flex items-center gap-1 pl-1.5 border-l border-white/25 text-emerald-400">
                        <Heart className="w-3.5 h-3.5 fill-emerald-400 text-emerald-400" />
                        {storyLikeCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={openStoryComments}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-xs font-semibold"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{storyCommentCount}</span>
                  </button>
                </div>
              ) : (
                /* Viewer Bottom Bar: Quick Emoji Reactions + Comment + Like */
                <>
                  <div className="flex items-center justify-center gap-2.5">
                    {STORY_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleSendReactionOrComment(emoji, true)}
                        className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/30 active:scale-125 transition-all flex items-center justify-center text-lg"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendReactionOrComment(replyText, false);
                      }}
                      className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-full border border-white/35 bg-black/40"
                    >
                      <input
                        type="text"
                        placeholder="Comment on story..."
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        className="flex-1 bg-transparent text-xs text-white placeholder:text-white/60 focus:outline-none"
                      />
                      {replyText.trim() && (
                        <button
                          type="submit"
                          disabled={sendingReply}
                          className="text-ig-blue font-semibold text-xs"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      )}
                    </form>

                    <button
                      type="button"
                      onClick={handleToggleStoryLike}
                      className="flex items-center gap-1 px-2.5 py-2 rounded-full bg-white/15 active:scale-125 transition-transform"
                    >
                      <Heart
                        className={`w-5 h-5 ${
                          isStoryLiked
                            ? 'text-ig-red fill-ig-red'
                            : 'text-white'
                        }`}
                      />
                      {storyLikeCount > 0 && (
                        <span className="text-xs font-semibold">
                          {storyLikeCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={openStoryComments}
                      className="flex items-center gap-1 px-2.5 py-2 rounded-full bg-white/15"
                    >
                      <MessageCircle className="w-5 h-5" />
                      {storyCommentCount > 0 && (
                        <span className="text-xs font-semibold">
                          {storyCommentCount}
                        </span>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* WhatsApp-Style Viewers & Likers Popup (Green Heart next to Likers) */}
            {viewersDrawerOpen && (
              <div
                onClick={() => setViewersDrawerOpen(false)}
                className="absolute inset-0 z-30 bg-black/65 flex items-end"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full h-[62%] bg-white dark:bg-ig-surface text-black dark:text-white rounded-t-2xl flex flex-col overflow-hidden"
                >
                  <div className="h-12 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <Eye className="w-4 h-4 text-emerald-500" />
                      <span>Seen by {mergedViewersList.length}</span>
                      <span className="text-ig-mutedDark font-normal">
                        • {storyLikeCount}{' '}
                        {storyLikeCount === 1 ? 'like' : 'likes'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewersDrawerOpen(false)}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                    {mergedViewersList.length === 0 ? (
                      <div className="py-12 text-center space-y-1">
                        <p className="text-xs font-semibold">No views yet</p>
                        <p className="text-[11px] text-ig-mutedDark">
                          Jab koi aapki story dekhega ya like karega, woh yahan
                          dikhega.
                        </p>
                      </div>
                    ) : (
                      mergedViewersList.map((viewer) => (
                        <div
                          key={viewer.id}
                          className="flex items-center justify-between gap-3 p-2 rounded-xl bg-neutral-50 dark:bg-ig-elevated"
                        >
                          <Link
                            to={`/profile/${viewer.profile?.username}`}
                            onClick={closeViewer}
                            className="flex items-center gap-2.5 min-w-0 flex-1"
                          >
                            <Avatar
                              src={viewer.profile?.avatar_url}
                              username={viewer.profile?.username}
                              size="sm"
                            />
                            <div className="min-w-0 text-xs">
                              <p className="font-semibold truncate">
                                @{viewer.profile?.username || 'user'}
                              </p>
                              {viewer.profile?.full_name && (
                                <p className="text-[11px] text-ig-mutedDark truncate">
                                  {viewer.profile.full_name}
                                </p>
                              )}
                            </div>
                          </Link>

                          {/* WhatsApp-Style Green Heart Badge for Likers */}
                          {viewer.liked && (
                            <span
                              title="Liked your story"
                              className="p-1.5 rounded-full bg-emerald-500/15 shrink-0"
                            >
                              <Heart className="w-4 h-4 text-emerald-500 fill-emerald-500" />
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Story Comments & Reactions Drawer */}
            {commentsDrawerOpen && (
              <div
                onClick={() => setCommentsDrawerOpen(false)}
                className="absolute inset-0 z-30 bg-black/65 flex items-end"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full h-[58%] bg-white dark:bg-ig-surface text-black dark:text-white rounded-t-2xl flex flex-col overflow-hidden"
                >
                  <div className="h-11 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between">
                    <span className="text-xs font-semibold">
                      Story Reactions & Comments ({storyComments.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setCommentsDrawerOpen(false)}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {loadingComments ? (
                      <div className="py-10 flex justify-center">
                        <Loader2 className="w-5 h-5 animate-spin text-ig-blue" />
                      </div>
                    ) : storyComments.length === 0 ? (
                      <p className="py-10 text-center text-xs text-ig-mutedDark">
                        No reactions or comments yet.
                      </p>
                    ) : (
                      storyComments.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center gap-2.5 text-xs"
                        >
                          <Avatar
                            src={c.profiles?.avatar_url}
                            username={c.profiles?.username}
                            size="xs"
                          />
                          <div className="flex-1">
                            <span className="font-semibold mr-1.5">
                              {c.profiles?.username}
                            </span>
                            <span className={c.is_reaction ? 'text-lg' : ''}>
                              {c.content}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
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
