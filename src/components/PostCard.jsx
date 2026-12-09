import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Send,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Avatar from './Avatar';

function formatTimeAgo(dateStr) {
  const diff = Math.max(
    1,
    Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  );
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export default function PostCard({
  post,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onDeletePost,
  onCommentCountChange,
}) {
  const { user } = useAuth();
  const [slideIndex, setSlideIndex] = useState(0);
  const [showBigHeart, setShowBigHeart] = useState(false);
  const [muted, setMuted] = useState(true);
  const [songPlaying, setSongPlaying] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedCaption, setExpandedCaption] = useState(false);
  const [quickComment, setQuickComment] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const lastTapRef = useRef(0);
  const songAudioRef = useRef(null);

  const mediaUrls = post.media_urls?.length ? post.media_urls : [];
  const mediaTypes = post.media_types || [];
  const isLiked = (post.likes || []).some((l) => l.user_id === user?.id);
  const isSaved = (post.saved_posts || []).some((s) => s.user_id === user?.id);
  const likeCount = (post.likes || []).length;
  const commentCount = post.comments?.[0]?.count ?? 0;
  const isOwner = post.user_id === user?.id;

  useEffect(() => {
    return () => {
      if (songAudioRef.current) {
        songAudioRef.current.pause();
      }
    };
  }, []);

  const togglePostSong = (e) => {
    e?.stopPropagation();
    if (!post.song_url) return;
    if (songPlaying) {
      songAudioRef.current?.pause();
      setSongPlaying(false);
      return;
    }
    if (!songAudioRef.current) songAudioRef.current = new Audio();
    const aud = songAudioRef.current;
    const startAt = Number(post.audio_start) || 0;
    const endAt = Number(post.audio_end) || 30;
    aud.src = post.song_url;
    aud.currentTime = startAt;
    aud.ontimeupdate = () => {
      if (aud.currentTime >= endAt) aud.currentTime = startAt;
    };
    aud.onended = () => setSongPlaying(false);
    aud.play().catch(() => {});
    setSongPlaying(true);
  };

  const triggerDoubleTapLike = () => {
    setShowBigHeart(true);
    setTimeout(() => setShowBigHeart(false), 850);
    if (!isLiked) {
      onToggleLike(post.id, false);
    }
  };

  const handleMediaTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      triggerDoubleTapLike();
    }
    lastTapRef.current = now;
  };

  const handleQuickComment = async (e) => {
    e.preventDefault();
    const clean = quickComment.trim();
    if (!clean || sendingComment || !user) return;
    setSendingComment(true);
    try {
      const { error } = await supabase.from('comments').insert({
        post_id: post.id,
        user_id: user.id,
        content: clean,
      });
      if (error) throw error;
      setQuickComment('');
      onCommentCountChange?.(post.id, commentCount + 1);
      toast.success('Comment posted');
    } catch (err) {
      toast.error(err.message || 'Could not post comment.');
    } finally {
      setSendingComment(false);
    }
  };

  const handleShareLink = () => {
    const url = `${window.location.origin}/?post=${post.id}`;
    navigator.clipboard?.writeText(url);
    toast.success('Post link copied!');
  };

  return (
    <article className="border-b border-ig-borderLight dark:border-ig-borderDark pb-4 mb-2 bg-white dark:bg-black">
      <div className="px-3 sm:px-0 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar
            src={post.profiles?.avatar_url}
            username={post.profiles?.username}
            size="sm"
            hasStory
            to={`/profile/${post.profiles?.username}`}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold truncate">
                {post.profiles?.username || 'instagram_user'}
              </span>
              <span className="text-xs text-ig-mutedLight dark:text-ig-mutedDark">
                • {formatTimeAgo(post.created_at)}
              </span>
            </div>
            {post.song_title ? (
              <button
                type="button"
                onClick={togglePostSong}
                className="flex items-center gap-1 text-[11px] text-ig-blue font-medium truncate hover:underline"
              >
                <Music2
                  className={`w-3 h-3 shrink-0 ${
                    songPlaying ? 'animate-spin' : ''
                  }`}
                />
                <span className="truncate">
                  {post.song_title} • {post.song_artist}
                </span>
              </button>
            ) : (
              post.location && (
                <p className="text-[11px] text-ig-mutedLight dark:text-ig-mutedDark truncate">
                  {post.location}
                </p>
              )
            )}
          </div>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-900"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {menuOpen && (
            <div
              onMouseLeave={() => setMenuOpen(false)}
              className="absolute right-0 mt-1 w-40 rounded-xl border border-ig-borderLight dark:border-ig-borderDark bg-white dark:bg-ig-elevated shadow-lg py-1 z-20 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  handleShareLink();
                }}
                className="w-full px-3.5 py-2 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Copy link
              </button>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeletePost(post.id);
                  }}
                  className="w-full px-3.5 py-2 text-left text-ig-red font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete post
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        onClick={handleMediaTap}
        className="relative w-full bg-neutral-100 dark:bg-ig-surface sm:rounded-md overflow-hidden select-none flex items-center justify-center max-h-[580px]"
      >
        {mediaTypes[slideIndex] === 'video' ? (
          <div className="relative w-full flex items-center justify-center bg-black">
            <video
              src={mediaUrls[slideIndex]}
              autoPlay
              loop
              muted={Boolean(post.song_url) || muted}
              playsInline
              onLoadedMetadata={(e) => {
                if (post.video_start) {
                  e.currentTarget.currentTime = Number(post.video_start);
                }
              }}
              onTimeUpdate={(e) => {
                const end = Number(post.video_end);
                const start = Number(post.video_start) || 0;
                if (end > 0 && e.currentTarget.currentTime >= end) {
                  e.currentTarget.currentTime = start;
                }
              }}
              className="w-full max-h-[580px] object-contain"
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (post.song_url) {
                  togglePostSong(e);
                } else {
                  setMuted((m) => !m);
                }
              }}
              className="absolute bottom-3 right-3 p-2 rounded-full bg-black/65 text-white"
            >
              {(post.song_url ? !songPlaying : muted) ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
          </div>
        ) : (
          <div className="relative w-full flex items-center justify-center">
            <img
              src={mediaUrls[slideIndex]}
              alt={post.caption || 'Instagram post'}
              className="w-full max-h-[580px] object-cover"
              loading="lazy"
            />
            {post.song_url && (
              <button
                type="button"
                onClick={togglePostSong}
                className="absolute bottom-3 right-3 p-2 rounded-full bg-black/65 text-white"
                title="Play / Mute song"
              >
                {songPlaying ? (
                  <Volume2 className="w-4 h-4 text-ig-blue" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        )}

        {showBigHeart && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <Heart className="w-24 h-24 text-white fill-white drop-shadow-xl animate-heart-pop" />
          </div>
        )}

        {mediaUrls.length > 1 && (
          <>
            <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-semibold">
              {slideIndex + 1}/{mediaUrls.length}
            </span>
            {slideIndex > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIndex((i) => i - 1);
                }}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 text-white"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            {slideIndex < mediaUrls.length - 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIndex((i) => i + 1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 text-white"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </>
        )}
      </div>

      <div className="px-3 sm:px-0 pt-3 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onToggleLike(post.id, isLiked)}
            className="active:scale-125 transition-transform"
          >
            <Heart
              className={`w-6 h-6 ${
                isLiked ? 'text-ig-red fill-ig-red' : 'hover:text-neutral-500'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => onOpenComments(post)}
            className="hover:text-neutral-500"
          >
            <MessageCircle className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={handleShareLink}
            className="hover:text-neutral-500"
          >
            <Send className="w-6 h-6" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onToggleSave(post.id, isSaved)}
          className="active:scale-110 transition-transform"
        >
          <Bookmark
            className={`w-6 h-6 ${
              isSaved
                ? 'fill-current text-black dark:text-white'
                : 'hover:text-neutral-500'
            }`}
          />
        </button>
      </div>

      <div className="px-3 sm:px-0 mt-2 space-y-1 text-sm">
        <p className="font-semibold">
          {likeCount === 1 ? '1 like' : `${likeCount.toLocaleString()} likes`}
        </p>

        {post.caption && (
          <p className="break-words">
            <span className="font-semibold mr-1.5">
              {post.profiles?.username}
            </span>
            {post.caption.length > 120 && !expandedCaption ? (
              <>
                {post.caption.slice(0, 120)}...{' '}
                <button
                  type="button"
                  onClick={() => setExpandedCaption(true)}
                  className="text-ig-mutedDark text-xs"
                >
                  more
                </button>
              </>
            ) : (
              post.caption
            )}
          </p>
        )}

        {commentCount > 0 && (
          <button
            type="button"
            onClick={() => onOpenComments(post)}
            className="block text-xs text-ig-mutedDark hover:underline pt-0.5"
          >
            View all {commentCount}{' '}
            {commentCount === 1 ? 'comment' : 'comments'}
          </button>
        )}

        <form
          onSubmit={handleQuickComment}
          className="flex items-center gap-2 pt-1"
        >
          <input
            type="text"
            placeholder="Add a comment..."
            value={quickComment}
            onChange={(e) => setQuickComment(e.target.value)}
            className="flex-1 bg-transparent text-xs focus:outline-none"
          />
          {quickComment.trim().length > 0 && (
            <button
              type="submit"
              disabled={sendingComment}
              className="text-xs font-semibold text-ig-blue"
            >
              Post
            </button>
          )}
        </form>
      </div>
    </article>
  );
}
