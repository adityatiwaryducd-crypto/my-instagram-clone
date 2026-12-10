import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  CornerUpLeft,
  Film,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Music2,
  Play,
  Search,
  Send,
  Smile,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';
import Avatar from '../components/Avatar';
import NotesBar from '../components/NotesBar';

const MESSAGE_REACTIONS = ['👍', '❤️', '😂', '😮', '😢'];

function formatLastSeen(lastSeenStr, fallbackUsername) {
  if (!lastSeenStr) return `@${fallbackUsername}`;
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(lastSeenStr).getTime()) / 1000));
  if (diffSec < 60) return 'Active just now';
  if (diffSec < 3600) return `Active ${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `Active ${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days <= 7) return `Active ${days}d ago`;
  return `@${fallbackUsername}`;
}

function formatMessageSeenTime(seenAtStr, createdAtStr) {
  const refStr = seenAtStr || createdAtStr;
  if (!refStr) return 'Seen just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(refStr).getTime()) / 1000));
  if (diffSec < 60) return 'Seen just now';
  if (diffSec < 3600) return `Seen ${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `Seen ${Math.floor(diffSec / 3600)}h ago`;
  return `Seen ${Math.floor(diffSec / 86400)}d ago`;
}

export default function DirectMessagesPage() {
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const bottomRef = useRef(null);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const chatChannelRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const [users, setUsers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activePartner, setActivePartner] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [, setTimeTick] = useState(0);

  // Real-time Online, Typing & Last Seen states
  const [onlineUserIds, setOnlineUserIds] = useState(new Set());
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerLastSeen, setPartnerLastSeen] = useState(null);

  const [replyingTo, setReplyingTo] = useState(null);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState(null);
  const [playingSharedReel, setPlayingSharedReel] = useState(null);

  // Refresh relative "Seen Xm ago" & "Active Xm ago" labels every 30 seconds
  useEffect(() => {
    const t = setInterval(() => setTimeTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const loadUsers = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await supabase
      .from('profiles')
      .select('id, username, full_name, avatar_url, last_seen')
      .neq('id', user.id)
      .limit(50);

    const list = data || [];
    setUsers(list);

    const preselectUsername = searchParams.get('user');
    if (preselectUsername) {
      const found = list.find(
        (u) => u.username.toLowerCase() === preselectUsername.toLowerCase()
      );
      if (found) {
        setActivePartner(found);
        setPartnerLastSeen(found.last_seen || null);
      }
    }
  }, [user?.id, searchParams]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  // Global Presence Channel
  useEffect(() => {
    if (!user?.id) return;
    const presenceChannel = supabase.channel('ig-global-presence', {
      config: { presence: { key: user.id } },
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState();
        setOnlineUserIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            user_id: user.id,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      supabase.removeChannel(presenceChannel);
    };
  }, [user?.id]);

  // Refresh active partner's last_seen
  useEffect(() => {
    if (!activePartner?.id) return;
    setPartnerLastSeen(activePartner.last_seen || null);

    const fetchPartnerStatus = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('last_seen')
        .eq('id', activePartner.id)
        .single();
      if (data?.last_seen) setPartnerLastSeen(data.last_seen);
    };

    fetchPartnerStatus();
    const timer = setInterval(fetchPartnerStatus, 25000);
    return () => clearInterval(timer);
  }, [activePartner?.id]);

  // 1-on-1 Typing Broadcast Channel
  useEffect(() => {
    setPartnerTyping(false);
    if (!user?.id || !activePartner?.id) {
      chatChannelRef.current = null;
      return;
    }

    const roomId = [user.id, activePartner.id].sort().join('_');
    const roomChannel = supabase.channel(`typing-room-${roomId}`);

    roomChannel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload?.user_id === activePartner.id) {
          setPartnerTyping(Boolean(payload.is_typing));
        }
      })
      .subscribe();

    chatChannelRef.current = roomChannel;

    return () => {
      supabase.removeChannel(roomChannel);
      chatChannelRef.current = null;
    };
  }, [user?.id, activePartner?.id]);

  const broadcastTyping = (isTypingNow) => {
    if (!chatChannelRef.current || !user?.id) return;
    chatChannelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { user_id: user.id, is_typing: isTypingNow },
    });
  };

  const handleDraftChange = (e) => {
    const val = e.target.value;
    setDraft(val);

    if (val.trim().length > 0) {
      broadcastTyping(true);
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        broadcastTyping(false);
      }, 2200);
    } else {
      clearTimeout(typingTimeoutRef.current);
      broadcastTyping(false);
    }
  };

  const loadConversation = useCallback(async () => {
    if (!user?.id || !activePartner?.id) return;
    setLoadingMessages(true);
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .or(
        `and(sender_id.eq.${user.id},receiver_id.eq.${activePartner.id}),and(sender_id.eq.${activePartner.id},receiver_id.eq.${user.id})`
      )
      .order('created_at', { ascending: true })
      .limit(120);

    if (!error && data) {
      const nowIso = new Date().toISOString();
      const unreadIds = data
        .filter((m) => m.sender_id === activePartner.id && !m.is_seen)
        .map((m) => m.id);

      const hydrated = data.map((m) =>
        unreadIds.includes(m.id) ? { ...m, is_seen: true, seen_at: nowIso } : m
      );
      setMessages(hydrated);

      if (unreadIds.length > 0) {
        supabase
          .from('messages')
          .update({ is_seen: true, seen_at: nowIso })
          .in('id', unreadIds)
          .then(() => {});
      }
    }
    setLoadingMessages(false);
  }, [user?.id, activePartner?.id]);

  useEffect(() => {
    setReplyingTo(null);
    setReactionPickerMsgId(null);
    loadConversation();
  }, [loadConversation]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partnerTyping]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`dm-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const msg = payload.new;
          const isCurrentChat =
            activePartner &&
            ((msg.sender_id === user.id && msg.receiver_id === activePartner.id) ||
              (msg.sender_id === activePartner.id && msg.receiver_id === user.id));

          if (isCurrentChat) {
            const nowIso = new Date().toISOString();
            const isIncoming = msg.sender_id === activePartner.id;
            if (isIncoming) {
              setPartnerTyping(false);
            }
            const nextMsg = isIncoming ? { ...msg, is_seen: true, seen_at: nowIso } : msg;
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, nextMsg]));

            if (isIncoming) {
              supabase
                .from('messages')
                .update({ is_seen: true, seen_at: nowIso })
                .eq('id', msg.id)
                .then(() => {});
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        (payload) => {
          const updated = payload.new;
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, activePartner]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || !activePartner || !user || sending) return;

    clearTimeout(typingTimeoutRef.current);
    broadcastTyping(false);

    setSending(true);
    setDraft('');
    const currentReply = replyingTo;
    setReplyingTo(null);

    const tempId = `temp-${Date.now()}`;
    const optimistic = {
      id: tempId,
      sender_id: user.id,
      receiver_id: activePartner.id,
      content: clean,
      reply_to_id: currentReply?.id || null,
      reply_to_text: currentReply?.text || null,
      reply_to_sender: currentReply?.senderName || null,
      is_seen: false,
      seen_at: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    let res = await supabase
      .from('messages')
      .insert({
        sender_id: user.id,
        receiver_id: activePartner.id,
        content: clean,
        reply_to_id: currentReply?.id || null,
        reply_to_text: currentReply?.text || null,
        reply_to_sender: currentReply?.senderName || null,
      })
      .select()
      .single();

    if (res.error) {
      res = await supabase
        .from('messages')
        .insert({
          sender_id: user.id,
          receiver_id: activePartner.id,
          content: clean,
        })
        .select()
        .single();
    }

    if (res.error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast.error(res.error.message || 'Could not send message.');
    } else if (res.data) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? res.data : m)));
    }
    setSending(false);
  };

  const handleSendMedia = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activePartner || !user || uploadingMedia) return;

    setUploadingMedia(true);
    try {
      const isVideo = file.type.startsWith('video/');
      const { publicUrl } = await uploadMediaToBucket('posts', user.id, file);

      const { data, error } = await supabase
        .from('messages')
        .insert({
          sender_id: user.id,
          receiver_id: activePartner.id,
          content: isVideo ? 'Sent a video' : 'Sent a photo',
          media_url: publicUrl,
          media_type: isVideo ? 'video' : 'image',
        })
        .select()
        .single();

      if (error) throw error;
      if (data) {
        setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
      }
    } catch (err) {
      toast.error(err.message || 'Could not send media.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleToggleReaction = async (msg, emoji) => {
    setReactionPickerMsgId(null);
    const nextReaction = msg.reaction === emoji ? null : emoji;
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, reaction: nextReaction } : m))
    );
    await supabase.from('messages').update({ reaction: nextReaction }).eq('id', msg.id);
  };

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) || (u.full_name || '').toLowerCase().includes(q)
    );
  });

  // Determine Active Partner's Live Status
  const isPartnerOnline = Boolean(
    activePartner &&
      (onlineUserIds.has(activePartner.id) ||
        (partnerLastSeen && Date.now() - new Date(partnerLastSeen).getTime() < 45000))
  );

  // Latest message in the thread (used to show "Seen just now" / "Seen 2m ago" right below the read message)
  const lastMessageInThread = messages[messages.length - 1];

  return (
    <div className="w-full max-w-4xl mx-auto h-[calc(100dvh-7rem)] md:h-[calc(100dvh-2rem)] md:my-4 border-0 sm:border border-ig-borderLight dark:border-white/15 sm:rounded-3xl overflow-hidden flex bg-white dark:bg-[#07080c] shadow-2xl">
      {/* Left Sidebar: Notes + People List */}
      <div
        className={`w-full md:w-80 border-r border-ig-borderLight dark:border-white/10 flex flex-col ${
          activePartner ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="h-14 px-4 border-b border-ig-borderLight dark:border-white/10 flex items-center justify-between shrink-0">
          <h1 className="text-base font-bold">@{profile?.username}</h1>
          <span className="text-xs text-ig-blue font-semibold">Direct</span>
        </div>

        <NotesBar />

        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="w-4 h-4 text-ig-mutedDark absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search people to chat..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-neutral-100 dark:bg-white/5 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-ig-borderLight/50 dark:divide-white/5">
          {filteredUsers.length === 0 ? (
            <p className="py-12 text-center text-xs text-ig-mutedDark px-4">
              No other users yet. Create a second account or invite a friend to chat!
            </p>
          ) : (
            filteredUsers.map((u) => {
              const userIsOnline =
                onlineUserIds.has(u.id) ||
                (u.last_seen && Date.now() - new Date(u.last_seen).getTime() < 45000);

              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setActivePartner(u)}
                  className={`ig-tap w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-neutral-50 dark:hover:bg-white/5 ${
                    activePartner?.id === u.id ? 'bg-neutral-100 dark:bg-white/10' : ''
                  }`}
                >
                  <div className="relative shrink-0">
                    <Avatar src={u.avatar_url} username={u.username} size="md" />
                    {userIsOnline && (
                      <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#07080c]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">
                      {u.full_name || u.username}
                    </p>
                    <p
                      className={`text-xs truncate ${
                        userIsOnline
                          ? 'text-emerald-400 font-medium'
                          : 'text-ig-mutedDark'
                      }`}
                    >
                      {userIsOnline
                        ? 'Online'
                        : formatLastSeen(u.last_seen, u.username)}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Pane: FULL FIXED SCREEN 1-on-1 Chat */}
      <div
        className={`${
          activePartner
            ? 'fixed inset-0 z-40 h-[100dvh] w-full md:static md:z-auto md:h-full md:flex-1 flex flex-col bg-white dark:bg-[#07080c] overflow-hidden'
            : 'hidden md:flex md:flex-1 flex-col bg-white dark:bg-[#07080c]'
        }`}
      >
        {!activePartner ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-2">
            <div className="w-16 h-16 rounded-full border-2 border-black dark:border-white/40 flex items-center justify-center">
              <MessageCircle className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-bold">Your Messages</h2>
            <p className="text-xs text-ig-mutedDark max-w-xs">
              Select an account on the left to chat, capture photos, or share Reels.
            </p>
          </div>
        ) : (
          <>
            {/* Fixed Top Chat Header */}
            <div className="h-14 px-3.5 border-b border-ig-borderLight dark:border-white/10 ig-glass flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActivePartner(null)}
                className="ig-tap p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="relative shrink-0">
                <Avatar
                  src={activePartner.avatar_url}
                  username={activePartner.username}
                  size="sm"
                  to={`/profile/${activePartner.username}`}
                />
                {isPartnerOnline && (
                  <span
                    title="Online"
                    className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0c0e16]"
                  />
                )}
              </div>

              <Link to={`/profile/${activePartner.username}`} className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">
                  {activePartner.full_name || activePartner.username}
                </p>

                {partnerTyping ? (
                  <p className="text-[11px] font-semibold text-emerald-400 animate-pulse truncate">
                    Typing...
                  </p>
                ) : isPartnerOnline ? (
                  <p className="text-[11px] font-semibold text-emerald-400 truncate">
                    Online
                  </p>
                ) : (
                  <p className="text-[11px] text-ig-mutedDark truncate">
                    {formatLastSeen(partnerLastSeen, activePartner.username)}
                  </p>
                )}
              </Link>
            </div>

            {/* Scrollable Messages Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 overscroll-contain">
              {loadingMessages ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-ig-blue" />
                </div>
              ) : messages.length === 0 ? (
                <div className="py-16 text-center space-y-1">
                  <p className="text-sm font-semibold">Say hi to @{activePartner.username} 👋</p>
                  <p className="text-xs text-ig-mutedDark">
                    Send messages, camera shots, note replies & reels in real time.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.sender_id === user?.id;
                  const hasSharedReel = Boolean(m.shared_reel_url);
                  const hasMedia = Boolean(m.media_url);
                  const hasNoteCard = Boolean(m.note_preview || m.note_song_title);
                  const defaultReelLabel = `Shared a reel by @${m.shared_reel_owner || 'creator'}`;
                  const showTextBubble =
                    m.content &&
                    (!hasSharedReel || m.content !== defaultReelLabel) &&
                    (!hasMedia || (m.content !== 'Sent a photo' && m.content !== 'Sent a video'));

                  const isLatestMsg = lastMessageInThread?.id === m.id;

                  return (
                    <div
                      key={m.id}
                      className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-1`}
                    >
                      {m.reply_to_text && (
                        <div
                          className={`text-[10px] text-ig-mutedDark flex flex-col ${
                            isMine ? 'items-end pr-2' : 'items-start pl-2'
                          }`}
                        >
                          <span>
                            {m.reply_to_sender === profile?.username
                              ? 'Replied to yourself'
                              : isMine
                              ? `Replied to @${m.reply_to_sender}`
                              : 'Replied to you'}
                          </span>
                          <div className="mt-0.5 px-3 py-1.5 rounded-2xl bg-neutral-200/70 dark:bg-white/10 text-xs text-neutral-600 dark:text-neutral-300 max-w-[220px] truncate border-l-2 border-ig-blue">
                            {m.reply_to_text}
                          </div>
                        </div>
                      )}

                      {hasNoteCard && (
                        <div
                          className={`flex flex-col ${
                            isMine ? 'items-end' : 'items-start'
                          } space-y-1`}
                        >
                          <span className="text-[11px] text-ig-mutedDark px-1">
                            {isMine ? 'Replied to their note' : 'Replied to your note'}
                          </span>
                          <div className="px-3.5 py-2.5 rounded-2xl bg-neutral-200/80 dark:bg-[#1b1e2b] border border-white/10 text-xs space-y-1 max-w-[230px]">
                            {m.note_song_title && (
                              <p className="font-semibold text-ig-blue flex items-center gap-1 truncate">
                                <Music2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {m.note_song_title}
                                  {m.note_song_artist ? ` • ${m.note_song_artist}` : ''}
                                </span>
                              </p>
                            )}
                            {m.note_preview && (
                              <p className="text-neutral-700 dark:text-slate-200">
                                {m.note_preview}
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {hasSharedReel && (
                        <button
                          type="button"
                          onClick={() => setPlayingSharedReel(m)}
                          className="relative w-48 sm:w-52 aspect-[9/14] rounded-2xl overflow-hidden bg-black border border-white/15 shadow-lg group/reel text-left"
                        >
                          <video
                            src={m.shared_reel_url}
                            muted
                            playsInline
                            className="w-full h-full object-cover opacity-90 group-hover/reel:scale-105 transition-transform"
                          />
                          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center gap-1.5 text-white text-[11px] font-semibold drop-shadow">
                            <Film className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              @{m.shared_reel_owner || 'creator'}
                            </span>
                          </div>

                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-xs flex items-center justify-center text-white">
                              <Play className="w-5 h-5 fill-white ml-0.5" />
                            </div>
                          </div>

                          <div className="absolute bottom-0 inset-x-0 p-2.5 bg-gradient-to-t from-black/85 to-transparent text-white">
                            {m.shared_reel_caption && (
                              <p className="text-[11px] line-clamp-1">{m.shared_reel_caption}</p>
                            )}
                            <p className="text-[10px] text-white/75">Tap to watch reel</p>
                          </div>
                        </button>
                      )}

                      {hasMedia && (
                        <div className="max-w-[230px] rounded-2xl overflow-hidden border border-white/15 bg-black shadow-md">
                          {m.media_type === 'video' ? (
                            <video
                              src={m.media_url}
                              controls
                              playsInline
                              className="w-full max-h-64 object-contain"
                            />
                          ) : (
                            <img
                              src={m.media_url}
                              alt="Shared media"
                              className="w-full max-h-64 object-cover"
                            />
                          )}
                        </div>
                      )}

                      {showTextBubble && (
                        <div
                          className={`flex items-center gap-1.5 max-w-[82%] ${
                            isMine ? 'flex-row-reverse' : 'flex-row'
                          }`}
                        >
                          <div
                            onDoubleClick={() => handleToggleReaction(m, '❤️')}
                            className={`px-3.5 py-2 rounded-2xl text-sm break-words shadow-xs ${
                              isMine
                                ? 'bg-gradient-to-r from-[#7c3aed] to-[#2563eb] text-white rounded-br-xs'
                                : 'bg-neutral-100 dark:bg-[#191c26] text-black dark:text-slate-100 border border-white/5 rounded-bl-xs'
                            }`}
                          >
                            {m.content}
                          </div>

                          <div className="flex items-center gap-1 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              title="Reply"
                              onClick={() =>
                                setReplyingTo({
                                  id: m.id,
                                  text: m.content,
                                  senderName: isMine
                                    ? profile?.username
                                    : activePartner.username,
                                })
                              }
                              className="ig-tap p-1 rounded-full hover:bg-neutral-200 dark:hover:bg-white/10 text-ig-mutedDark"
                            >
                              <CornerUpLeft className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              title="React"
                              onClick={() =>
                                setReactionPickerMsgId((id) => (id === m.id ? null : m.id))
                              }
                              className="ig-tap p-1 rounded-full hover:bg-neutral-200 dark:hover:bg-white/10 text-ig-mutedDark"
                            >
                              <Smile className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}

                      {reactionPickerMsgId === m.id && (
                        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-[#181b26] border border-white/15 shadow-lg">
                          {MESSAGE_REACTIONS.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => handleToggleReaction(m, em)}
                              className="ig-tap text-base"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}

                      {m.reaction && (
                        <button
                          type="button"
                          onClick={() => handleToggleReaction(m, m.reaction)}
                          className="ig-tap -mt-1 px-2 py-0.5 rounded-full bg-neutral-200 dark:bg-[#1d202d] border border-white/15 text-xs shadow-xs"
                        >
                          {m.reaction}
                        </button>
                      )}

                      {/* Live Seen indicator right below the read message ("Seen just now" / "Seen 2m ago") */}
                      {isLatestMsg && m.is_seen && (
                        <span
                          className={`text-[10px] text-ig-mutedDark ${
                            isMine ? 'pr-1' : 'pl-1'
                          }`}
                        >
                          {formatMessageSeenTime(m.seen_at, m.created_at)}
                        </span>
                      )}
                    </div>
                  );
                })
              )}

              {/* Live Typing Bubble inside chat thread */}
              {partnerTyping && (
                <div className="flex items-center gap-2">
                  <Avatar
                    src={activePartner.avatar_url}
                    username={activePartner.username}
                    size="xs"
                  />
                  <div className="px-3.5 py-2 rounded-2xl bg-neutral-100 dark:bg-[#191c26] border border-white/5 text-xs text-ig-mutedDark flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:150ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:300ms]" />
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {replyingTo && (
              <div className="px-4 py-2 bg-neutral-100 dark:bg-white/10 border-t border-white/10 flex items-center justify-between text-xs shrink-0">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-ig-blue">
                    Replying to @{replyingTo.senderName}
                  </p>
                  <p className="text-ig-mutedDark truncate">{replyingTo.text}</p>
                </div>
                <button type="button" onClick={() => setReplyingTo(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Fixed Bottom Input Bar */}
            <form
              onSubmit={handleSendMessage}
              className="p-2.5 px-3 border-t border-ig-borderLight dark:border-white/10 ig-glass flex items-center gap-2 shrink-0"
            >
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*,video/*"
                capture="environment"
                onChange={handleSendMedia}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*,video/*"
                onChange={handleSendMedia}
                className="hidden"
              />

              <button
                type="button"
                disabled={uploadingMedia}
                onClick={() => cameraInputRef.current?.click()}
                title="Open Camera"
                className="ig-primary-btn p-2.5 rounded-full shrink-0 disabled:opacity-45"
              >
                {uploadingMedia ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </button>

              <div className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-full bg-neutral-100 dark:bg-white/10 border border-transparent focus-within:border-ig-blue/60">
                <input
                  type="text"
                  placeholder="Message..."
                  value={draft}
                  onChange={handleDraftChange}
                  className="flex-1 bg-transparent text-sm focus:outline-none"
                />

                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => galleryInputRef.current?.click()}
                  title="Send photo or video from gallery"
                  className="ig-tap text-ig-mutedDark hover:text-ig-blue"
                >
                  <ImageIcon className="w-5 h-5" />
                </button>
              </div>

              <button
                type="submit"
                disabled={!draft.trim() || sending}
                className="ig-primary-btn p-2.5 rounded-full disabled:opacity-40 shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </div>

      {/* Full-Screen Shared Reel Player Modal */}
      {playingSharedReel && (
        <div
          onClick={() => setPlayingSharedReel(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[380px] h-[82vh] rounded-3xl overflow-hidden bg-black border border-white/15 flex flex-col justify-between"
          >
            <div className="absolute top-0 inset-x-0 z-20 p-3.5 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between text-white">
              <span className="text-xs font-semibold">
                @{playingSharedReel.shared_reel_owner || 'creator'}
              </span>
              <button
                type="button"
                onClick={() => setPlayingSharedReel(null)}
                className="p-1.5 rounded-full bg-black/50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <video
              src={playingSharedReel.shared_reel_url}
              autoPlay
              loop
              controls
              playsInline
              className="w-full h-full object-contain"
            />

            <div className="p-3 bg-neutral-950 border-t border-white/10 flex items-center justify-between text-xs text-white">
              <span className="truncate flex-1 pr-2">
                {playingSharedReel.shared_reel_caption || 'Shared Reel'}
              </span>
              {playingSharedReel.shared_reel_id && (
                <Link
                  to={`/reels?reel=${playingSharedReel.shared_reel_id}`}
                  onClick={() => setPlayingSharedReel(null)}
                  className="ig-primary-btn px-3 py-1.5 rounded-xl font-semibold shrink-0"
                >
                  Open in Reels
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}