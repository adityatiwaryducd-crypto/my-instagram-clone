import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Loader2, Send, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Avatar from './Avatar';

const QUICK_EMOJIS = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];

function formatShortAge(dateStr) {
  const diff = Math.max(1, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

export default function CommentsModal({
  post = null,
  reel = null,
  onClose,
  onCommentCountChange,
}) {
  const { user, profile } = useAuth();
  const inputRef = useRef(null);

  const isReel = Boolean(reel);
  const target = reel || post;
  const targetId = target?.id;

  const commentsTable = isReel ? 'reel_comments' : 'comments';
  const likesTable = isReel ? 'reel_comment_likes' : 'comment_likes';
  const fkColumn = isReel ? 'reel_id' : 'post_id';

  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reply state: { parentId: rootCommentId, username: string }
  const [replyingTo, setReplyingTo] = useState(null);
  // Expanded replies map: { [rootCommentId]: boolean }
  const [expandedReplies, setExpandedReplies] = useState({});

  const loadComments = useCallback(async () => {
    if (!targetId) return;
    setLoading(true);
    const selectClause = isReel
      ? `
        id,
        user_id,
        parent_id,
        content,
        created_at,
        profiles:user_id (id, username, full_name, avatar_url),
        reel_comment_likes (user_id)
      `
      : `
        id,
        user_id,
        parent_id,
        content,
        created_at,
        profiles:user_id (id, username, full_name, avatar_url),
        comment_likes (user_id)
      `;

    const { data, error } = await supabase
      .from(commentsTable)
      .select(selectClause)
      .eq(fkColumn, targetId)
      .order('created_at', { ascending: true });

    if (!error && data) {
      const normalized = data.map((c) => ({
        ...c,
        likesList: isReel ? c.reel_comment_likes || [] : c.comment_likes || [],
      }));
      setComments(normalized);
    }
    setLoading(false);
  }, [targetId, isReel, commentsTable, fkColumn]);

  useEffect(() => {
    if (targetId) {
      setReplyingTo(null);
      setText('');
      loadComments();
    }
  }, [targetId, loadComments]);

  if (!target) return null;

  const handleStartReply = (rootCommentId, targetUsername) => {
    setReplyingTo({ parentId: rootCommentId, username: targetUsername });
    if (targetUsername && !text.startsWith(`@${targetUsername}`)) {
      setText(`@${targetUsername} `);
    }
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || submitting || !user) return;
    setSubmitting(true);

    try {
      const insertPayload = {
        [fkColumn]: targetId,
        user_id: user.id,
        content: clean,
        parent_id: replyingTo?.parentId || null,
      };

      const { data, error } = await supabase
        .from(commentsTable)
        .insert(insertPayload)
        .select(
          `
          id,
          user_id,
          parent_id,
          content,
          created_at,
          profiles:user_id (id, username, full_name, avatar_url)
        `
        )
        .single();

      if (error) throw error;

      const created = { ...data, likesList: [] };
      const nextList = [...comments, created];
      setComments(nextList);
      onCommentCountChange?.(targetId, nextList.length);

      if (replyingTo?.parentId) {
        setExpandedReplies((prev) => ({ ...prev, [replyingTo.parentId]: true }));
      }

      setText('');
      setReplyingTo(null);
    } catch (err) {
      toast.error(err.message || 'Could not post comment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCommentLike = async (commentId, currentlyLiked) => {
    if (!user) return;

    setComments((prev) =>
      prev.map((c) => {
        if (c.id !== commentId) return c;
        const nextLikes = currentlyLiked
          ? c.likesList.filter((l) => l.user_id !== user.id)
          : [...c.likesList, { user_id: user.id }];
        return { ...c, likesList: nextLikes };
      })
    );

    if (currentlyLiked) {
      await supabase
        .from(likesTable)
        .delete()
        .match({ comment_id: commentId, user_id: user.id });
    } else {
      await supabase
        .from(likesTable)
        .insert({ comment_id: commentId, user_id: user.id });
    }
  };

  const handleDeleteComment = async (commentId) => {
    const nextList = comments.filter(
      (c) => c.id !== commentId && c.parent_id !== commentId
    );
    setComments(nextList);
    onCommentCountChange?.(targetId, nextList.length);
    await supabase.from(commentsTable).delete().eq('id', commentId);
    toast.success('Comment deleted');
  };

  const rootComments = comments.filter((c) => !c.parent_id);
  const repliesByParent = new Map();
  for (const c of comments) {
    if (c.parent_id) {
      const arr = repliesByParent.get(c.parent_id) || [];
      arr.push(c);
      repliesByParent.set(c.parent_id, arr);
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-[76vh] sm:h-[78vh] bg-white dark:bg-[#12141f] text-black dark:text-slate-100 rounded-t-3xl sm:rounded-3xl border border-ig-borderLight dark:border-white/15 flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
      >
        {/* Top Handle & Title */}
        <div className="pt-2.5 pb-2 px-4 border-b border-ig-borderLight dark:border-white/10 shrink-0">
          <div className="w-10 h-1 rounded-full bg-neutral-300 dark:bg-white/25 mx-auto mb-2" />
          <div className="flex items-center justify-between">
            <span className="w-6" />
            <h3 className="text-sm font-bold">Comments</h3>
            <button
              type="button"
              onClick={onClose}
              className="ig-tap p-1 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Comments & Nested Replies List */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
          {loading ? (
            <div className="py-16 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-ig-blue" />
            </div>
          ) : rootComments.length === 0 ? (
            <div className="py-16 text-center space-y-1">
              <p className="text-base font-bold">No comments yet</p>
              <p className="text-xs text-ig-mutedDark">Start the conversation below.</p>
            </div>
          ) : (
            rootComments.map((comment) => {
              const isCommentLiked = comment.likesList.some((l) => l.user_id === user?.id);
              const likeCount = comment.likesList.length;
              const replies = repliesByParent.get(comment.id) || [];
              const isExpanded = Boolean(expandedReplies[comment.id]);

              return (
                <div key={comment.id} className="space-y-2.5">
                  {/* Main Comment Row */}
                  <div className="flex items-start gap-3">
                    <Avatar
                      src={comment.profiles?.avatar_url}
                      username={comment.profiles?.username}
                      size="sm"
                      to={`/profile/${comment.profiles?.username}`}
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <Link
                          to={`/profile/${comment.profiles?.username}`}
                          onClick={onClose}
                          className="font-semibold hover:underline"
                        >
                          {comment.profiles?.username || 'user'}
                        </Link>
                        <span className="text-[11px] text-ig-mutedDark">
                          {formatShortAge(comment.created_at)}
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm mt-0.5 break-words leading-relaxed">
                        {comment.content}
                      </p>

                      {/* Reply & Delete Actions */}
                      <div className="flex items-center gap-4 mt-1.5 text-[11px] font-semibold text-ig-mutedDark">
                        <button
                          type="button"
                          onClick={() =>
                            handleStartReply(comment.id, comment.profiles?.username)
                          }
                          className="ig-tap hover:text-black dark:hover:text-white"
                        >
                          Reply
                        </button>

                        {comment.user_id === user?.id && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(comment.id)}
                            className="ig-tap hover:text-ig-red flex items-center gap-0.5"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Right Side Heart Like + Count */}
                    <button
                      type="button"
                      onClick={() => handleToggleCommentLike(comment.id, isCommentLiked)}
                      className="ig-tap flex flex-col items-center gap-0.5 pt-1 shrink-0"
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          isCommentLiked
                            ? 'text-ig-red fill-ig-red'
                            : 'text-ig-mutedDark hover:text-ig-red'
                        }`}
                      />
                      {likeCount > 0 && (
                        <span className="text-[10px] text-ig-mutedDark font-medium">
                          {likeCount}
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Nested Replies Section */}
                  {replies.length > 0 && (
                    <div className="pl-11 space-y-2.5">
                      {!isExpanded ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReplies((prev) => ({ ...prev, [comment.id]: true }))
                          }
                          className="ig-tap flex items-center gap-2 text-[11px] font-semibold text-ig-mutedDark hover:text-white"
                        >
                          <span className="w-6 h-[1px] bg-neutral-400/50" />
                          <span>
                            View {replies.length}{' '}
                            {replies.length === 1 ? 'more reply' : 'more replies'}
                          </span>
                        </button>
                      ) : (
                        <>
                          {replies.map((rep) => {
                            const isRepLiked = rep.likesList.some(
                              (l) => l.user_id === user?.id
                            );
                            const repLikeCount = rep.likesList.length;
                            return (
                              <div key={rep.id} className="flex items-start gap-2.5">
                                <Avatar
                                  src={rep.profiles?.avatar_url}
                                  username={rep.profiles?.username}
                                  size="xs"
                                  to={`/profile/${rep.profiles?.username}`}
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 text-xs">
                                    <span className="font-semibold">
                                      {rep.profiles?.username || 'user'}
                                    </span>
                                    <span className="text-[10px] text-ig-mutedDark">
                                      {formatShortAge(rep.created_at)}
                                    </span>
                                  </div>
                                  <p className="text-xs mt-0.5 break-words">{rep.content}</p>
                                  <div className="flex items-center gap-3 mt-1 text-[10px] font-semibold text-ig-mutedDark">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleStartReply(
                                          comment.id,
                                          rep.profiles?.username
                                        )
                                      }
                                      className="ig-tap hover:text-white"
                                    >
                                      Reply
                                    </button>
                                    {rep.user_id === user?.id && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteComment(rep.id)}
                                        className="ig-tap hover:text-ig-red"
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleCommentLike(rep.id, isRepLiked)
                                  }
                                  className="ig-tap flex flex-col items-center gap-0.5 pt-0.5 shrink-0"
                                >
                                  <Heart
                                    className={`w-3.5 h-3.5 ${
                                      isRepLiked
                                        ? 'text-ig-red fill-ig-red'
                                        : 'text-ig-mutedDark'
                                    }`}
                                  />
                                  {repLikeCount > 0 && (
                                    <span className="text-[10px] text-ig-mutedDark">
                                      {repLikeCount}
                                    </span>
                                  )}
                                </button>
                              </div>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedReplies((prev) => ({
                                ...prev,
                                [comment.id]: false,
                              }))
                            }
                            className="text-[11px] font-semibold text-ig-mutedDark hover:text-white"
                          >
                            Hide replies
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Replying-To Banner */}
        {replyingTo && (
          <div className="px-4 py-1.5 bg-neutral-100 dark:bg-white/10 flex items-center justify-between text-xs text-ig-mutedDark shrink-0">
            <span>
              Replying to <strong className="text-ig-blue">@{replyingTo.username}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setReplyingTo(null);
                setText('');
              }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Emoji Bar + Comment Input */}
        <div className="border-t border-ig-borderLight dark:border-white/10 bg-white dark:bg-[#0e1019] p-3 space-y-2.5 shrink-0">
          <div className="flex items-center justify-between px-1">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  setText((prev) => prev + emoji);
                  inputRef.current?.focus();
                }}
                className="ig-tap text-xl leading-none"
              >
                {emoji}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
            <Avatar src={profile?.avatar_url} username={profile?.username} size="sm" />
            <div className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-full bg-neutral-100 dark:bg-white/10 border border-transparent focus-within:border-ig-blue/60">
              <input
                ref={inputRef}
                type="text"
                placeholder={
                  replyingTo
                    ? `Reply to @${replyingTo.username}...`
                    : 'What do you think of this?'
                }
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="flex-1 bg-transparent text-xs sm:text-sm focus:outline-none"
              />
              {text.trim().length > 0 && (
                <button
                  type="submit"
                  disabled={submitting}
                  className="ig-tap text-xs font-bold text-ig-blue hover:text-ig-blueHover disabled:opacity-45 flex items-center gap-1"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}