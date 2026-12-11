import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  CornerUpLeft,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MessageCircle,
  Music2,
  Palette,
  Pencil,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';
import Avatar from '../components/Avatar';
import NotesBar from '../components/NotesBar';

const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '😡', '👍'];
const EXTRA_REACTIONS = [
  '🔥', '🥰', '😍', '👏', '🙌', '💯', '🎉', '🙏',
  '😭', '🤯', '🥳', '😎', '🤝', '✨', '💔', '👌',
];

export const CHAT_THEMES = [
  {
    id: 'default',
    name: 'Default (App Theme)',
    emoji: '✨',
    bgStyle: null,
    bubbleMine: null,
    bubbleTheirs: null,
    isDark: null,
  },
  {
    id: 'love',
    name: 'Love & Romance',
    emoji: '❤️',
    bgStyle: 'radial-gradient(circle at top right, #4c0519, #190512 65%, #090308)',
    bubbleMine: 'linear-gradient(135deg, #f43f5e, #db2777)',
    bubbleTheirs: 'rgba(255, 228, 230, 0.16)',
    isDark: true,
  },
  {
    id: 'happy',
    name: 'Happy Sunshine',
    emoji: '☀️',
    bgStyle: 'linear-gradient(160deg, #fef3c7, #ffedd5 55%, #fef9c3)',
    bubbleMine: 'linear-gradient(135deg, #f59e0b, #ea580c)',
    bubbleTheirs: '#ffffff',
    isDark: false,
  },
  {
    id: 'midnight',
    name: 'Midnight Galaxy',
    emoji: '🌌',
    bgStyle: 'radial-gradient(circle at bottom left, #1e1b4b, #090d16 70%)',
    bubbleMine: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
    bubbleTheirs: 'rgba(255, 255, 255, 0.12)',
    isDark: true,
  },
  {
    id: 'ocean',
    name: 'Ocean Lagoon',
    emoji: '🌊',
    bgStyle: 'linear-gradient(165deg, #042f2e, #082f49 60%, #020617)',
    bubbleMine: 'linear-gradient(135deg, #06b6d4, #0284c7)',
    bubbleTheirs: 'rgba(207, 250, 254, 0.14)',
    isDark: true,
  },
  {
    id: 'sunset',
    name: 'Sunset Glow',
    emoji: '🌅',
    bgStyle: 'linear-gradient(155deg, #431407, #4a044e 60%, #0f0714)',
    bubbleMine: 'linear-gradient(135deg, #fb7185, #f97316)',
    bubbleTheirs: 'rgba(255, 237, 213, 0.15)',
    isDark: true,
  },
];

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

function formatMsgTime(createdAtStr) {
  if (!createdAtStr) return '';
  return new Date(createdAtStr).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DirectMessagesPage() {
  const { user, profile } = useAuth();
  const { appTheme, appCustomBgUrl } = useTheme();
  const [searchParams] = useSearchParams();
  const bottomRef = useRef(null);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const chatBgInputRef = useRef(null);
  const chatChannelRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const longPressTimerRef = useRef(null);

  const [users, setUsers] = useState([]);
  const [storyUserIds, setStoryUserIds] = useState(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [activePartner, setActivePartner] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadingChatBg, setUploadingChatBg] = useState(false);
  const [downloadingMedia, setDownloadingMedia] = useState(false);
  const [, setTimeTick] = useState(0);

  // Real-time Online, Typing & Last Seen states
  const [onlineUserIds, setOnlineUserIds] = useState(new Set());
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerLastSeen, setPartnerLastSeen] = useState(null);

  // Reply, Edit, Long-Press Context Menu, Full-Screen Media & Per-Chat Theme
  const [replyingTo, setReplyingTo] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [longPressMsg, setLongPressMsg] = useState(null);
  const [showAllEmojis, setShowAllEmojis] = useState(false);
  const [playingSharedReel, setPlayingSharedReel] = useState(null);
  const [fullScreenMedia, setFullScreenMedia] = useState(null);
  const [chatThemeId, setChatThemeId] = useState('default');
  const [chatCustomBgUrl, setChatCustomBgUrl] = useState('');
  const [chatThemePickerOpen, setChatThemePickerOpen] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setTimeTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const loadUsers = useCallback(async () => {
    if (!user?.id) return;
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [{ data }, { data: activeStories }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url, last_seen')
        .neq('id', user.id)
        .limit(50),
      supabase
        .from('stories')
        .select('user_id')
        .gt('created_at', since24h),
    ]);

    const list = data || [];
    setUsers(list);
    if (activeStories) {
      setStoryUserIds(new Set(activeStories.map((s) => s.user_id)));
    }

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

  const applyRawThemeValue = (val) => {
    if (!val || val === 'default') {
      setChatThemeId('default');
      setChatCustomBgUrl('');
    } else if (val.startsWith('img:')) {
      setChatThemeId('custom_img');
      setChatCustomBgUrl(val.slice(4));
    } else {
      setChatThemeId(val);
      setChatCustomBgUrl('');
    }
  };

  useEffect(() => {
    if (!user?.id || !activePartner?.id) {
      applyRawThemeValue('default');
      return;
    }

    const roomId = [user.id, activePartner.id].sort().join('_');
    const localSaved = localStorage.getItem(`ig_chat_theme_${roomId}`);
    applyRawThemeValue(localSaved || 'default');

    supabase
      .from('chat_themes')
      .select('theme_id')
      .eq('room_id', roomId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.theme_id) {
          applyRawThemeValue(data.theme_id);
          localStorage.setItem(`ig_chat_theme_${roomId}`, data.theme_id);
        }
      });

    const themeSub = supabase
      .channel(`chat-theme-sync-${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_themes' },
        (payload) => {
          if (payload.new?.room_id === roomId && payload.new?.theme_id) {
            applyRawThemeValue(payload.new.theme_id);
            localStorage.setItem(`ig_chat_theme_${roomId}`, payload.new.theme_id);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(themeSub);
    };
  }, [user?.id, activePartner?.id]);

  const handleSelectChatTheme = async (themeId) => {
    if (!user?.id || !activePartner?.id) return;
    const roomId = [user.id, activePartner.id].sort().join('_');
    applyRawThemeValue(themeId);
    setChatThemePickerOpen(false);
    localStorage.setItem(`ig_chat_theme_${roomId}`, themeId);

    const chosen = CHAT_THEMES.find((t) => t.id === themeId);
    toast.success(`Chat theme: ${chosen?.name || 'Updated'} ${chosen?.emoji || ''}`);

    await supabase
      .from('chat_themes')
      .upsert({ room_id: roomId, theme_id: themeId, updated_at: new Date().toISOString() });
  };

  const handleUploadChatWallpaper = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id || !activePartner?.id) return;

    setUploadingChatBg(true);
    try {
      const { publicUrl } = await uploadMediaToBucket('posts', user.id, file);
      const roomId = [user.id, activePartner.id].sort().join('_');
      const storedVal = `img:${publicUrl}`;
      applyRawThemeValue(storedVal);
      setChatThemePickerOpen(false);
      localStorage.setItem(`ig_chat_theme_${roomId}`, storedVal);
      toast.success('Chat wallpaper updated! 🖼️');

      await supabase
        .from('chat_themes')
        .upsert({ room_id: roomId, theme_id: storedVal, updated_at: new Date().toISOString() });
    } catch (err) {
      toast.error(err.message || 'Could not upload chat wallpaper.');
    } finally {
      setUploadingChatBg(false);
    }
  };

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
      .order('created_at', { ascending: false })
      .limit(1000);

    if (!error && data) {
      const chronological = [...data].reverse();
      const nowIso = new Date().toISOString();
      const unreadIds = chronological
        .filter((m) => m.sender_id === activePartner.id && !m.is_seen)
        .map((m) => m.id);

      const hydrated = chronological.map((m) =>
        unreadIds.includes(m.id) ? { ...m, is_seen: true, seen_at: nowIso } : m
      );
      setMessages(hydrated);

      if (unreadIds.length > 0) {
        supabase
          .from('messages')
          .update({ is_seen: true, seen_at: nowIso })
          .in('id', unreadIds)
          .then(({ error: seenErr }) => {
            if (seenErr) {
              supabase
                .from('messages')
                .update({ is_seen: true })
                .in('id', unreadIds)
                .then(() => {});
            }
          });
      }
    }
    setLoadingMessages(false);
  }, [user?.id, activePartner?.id]);

  useEffect(() => {
    setReplyingTo(null);
    setEditingMessage(null);
    setDraft('');
    setLongPressMsg(null);
    setShowAllEmojis(false);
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
                .then(({ error: seenErr }) => {
                  if (seenErr) {
                    supabase
                      .from('messages')
                      .update({ is_seen: true })
                      .eq('id', msg.id)
                      .then(() => {});
                  }
                });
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
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages' },
        (payload) => {
          const deletedId = payload.old?.id;
          if (deletedId) {
            setMessages((prev) => prev.filter((m) => m.id !== deletedId));
          }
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

    if (editingMessage) {
      const targetMsg = editingMessage;
      setEditingMessage(null);
      setDraft('');

      setMessages((prev) =>
        prev.map((m) =>
          m.id === targetMsg.id ? { ...m, content: clean, is_edited: true } : m
        )
      );

      let { error } = await supabase
        .from('messages')
        .update({ content: clean, is_edited: true })
        .eq('id', targetMsg.id);

      if (error) {
        const retry = await supabase
          .from('messages')
          .update({ content: clean })
          .eq('id', targetMsg.id);
        error = retry.error;
      }

      if (error) {
        toast.error(error.message || 'Could not edit message.');
      } else {
        toast.success('Message edited');
      }
      return;
    }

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
      is_edited: false,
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

  const handleDownloadMedia = async (url, type = 'image') => {
    if (!url || downloadingMedia) return;
    setDownloadingMedia(true);
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const ext = type === 'video' ? 'mp4' : 'jpg';
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `instagram-${Date.now()}.${ext}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
      toast.success('Saved to your device!');
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      setDownloadingMedia(false);
    }
  };

  const handleToggleReaction = async (msg, emoji) => {
    setLongPressMsg(null);
    setShowAllEmojis(false);
    const nextReaction = msg.reaction === emoji ? null : emoji;
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, reaction: nextReaction } : m))
    );
    await supabase.from('messages').update({ reaction: nextReaction }).eq('id', msg.id);
  };

  const handleCopyMessage = async (msg) => {
    setLongPressMsg(null);
    setShowAllEmojis(false);
    try {
      await navigator.clipboard.writeText(msg.content || msg.media_url || '');
      toast.success('Copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  const handleUnsendMessage = async (msg) => {
    setLongPressMsg(null);
    setShowAllEmojis(false);
    if (!msg || String(msg.id).startsWith('temp-')) return;

    const prev = messages;
    setMessages((list) => list.filter((m) => m.id !== msg.id));

    const { error } = await supabase.from('messages').delete().eq('id', msg.id);
    if (error) {
      setMessages(prev);
      toast.error(error.message || 'Could not unsend message.');
    } else {
      toast.success('Message unsent');
    }
  };

  // Long-press touch/pointer handlers (opens Instagram-style popup after 450ms hold)
  const startLongPress = (msg) => {
    clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      setShowAllEmojis(false);
      setLongPressMsg(msg);
    }, 450);
  };

  const cancelLongPress = () => {
    clearTimeout(longPressTimerRef.current);
  };

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) || (u.full_name || '').toLowerCase().includes(q)
    );
  });

  const isPartnerOnline = Boolean(
    activePartner &&
      (onlineUserIds.has(activePartner.id) ||
        (partnerLastSeen && Date.now() - new Date(partnerLastSeen).getTime() < 45000))
  );

  const lastMessageInThread = messages[messages.length - 1];

  const selectedChatTheme = CHAT_THEMES.find((t) => t.id === chatThemeId) || CHAT_THEMES[0];
  const hasCustomChatTheme = Boolean(chatCustomBgUrl) || selectedChatTheme.id !== 'default';
  const effectiveChatIsDark = chatCustomBgUrl
    ? true
    : hasCustomChatTheme
    ? selectedChatTheme.isDark
    : Boolean(appCustomBgUrl) || appTheme.isDark;

  const effectiveChatContainerStyle = chatCustomBgUrl
    ? {
        backgroundImage: `linear-gradient(rgba(7, 8, 12, 0.58), rgba(7, 8, 12, 0.68)), url(${chatCustomBgUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        color: '#f8fafc',
      }
    : hasCustomChatTheme
    ? {
        background: selectedChatTheme.bgStyle,
        color: effectiveChatIsDark ? '#f1f5f9' : '#0f172a',
      }
    : appCustomBgUrl
    ? {
        backgroundImage: `linear-gradient(rgba(7, 8, 12, 0.72), rgba(7, 8, 12, 0.78)), url(${appCustomBgUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        color: '#f8fafc',
      }
    : {
        background: appTheme.bg,
        color: effectiveChatIsDark ? '#f1f5f9' : '#0f172a',
      };

  const effectiveMyBubble =
    !chatCustomBgUrl && hasCustomChatTheme
      ? selectedChatTheme.bubbleMine
      : appTheme.bubbleMine;

  return (
    <div
      style={{ backgroundColor: appCustomBgUrl ? 'transparent' : appTheme.bg }}
      className="w-full max-w-4xl mx-auto h-[calc(100dvh-7rem)] md:h-[calc(100dvh-2rem)] md:my-4 border-0 sm:border border-ig-borderLight dark:border-white/15 sm:rounded-3xl overflow-hidden flex shadow-2xl"
    >
      {/* Left Sidebar: Notes + People List */}
      <div
        className={`w-full md:w-80 border-r border-ig-borderLight dark:border-white/10 flex flex-col ${
          activePartner ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="h-14 px-4 border-b border-ig-borderLight dark:border-white/10 flex items-center justify-between shrink-0">
          <Link to="/profile" className="text-base font-bold hover:opacity-80">
            @{profile?.username}
          </Link>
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
              className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-neutral-200/60 dark:bg-white/5 focus:outline-none"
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
                <div
                  key={u.id}
                  onClick={() => setActivePartner(u)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setActivePartner(u)}
                  className={`ig-tap w-full px-4 py-3 flex items-center gap-3 text-left cursor-pointer hover:bg-neutral-200/40 dark:hover:bg-white/5 ${
                    activePartner?.id === u.id ? 'bg-neutral-200/60 dark:bg-white/10' : ''
                  }`}
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="relative shrink-0"
                  >
                    <Avatar
                      src={u.avatar_url}
                      username={u.username}
                      userId={u.id}
                      hasStory={storyUserIds.has(u.id)}
                      size="md"
                    />
                    {userIsOnline && (
                      <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#07080c] pointer-events-none" />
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
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Pane: FULL FIXED SCREEN 1-on-1 Chat */}
      <div
        style={effectiveChatContainerStyle}
        className={`${
          activePartner
            ? 'fixed inset-0 z-40 h-[100dvh] w-full md:static md:z-auto md:h-full md:flex-1 flex flex-col overflow-hidden transition-all duration-300'
            : 'hidden md:flex md:flex-1 flex-col'
        }`}
      >
        {!activePartner ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-2">
            <div className="w-16 h-16 rounded-full border-2 border-current/40 flex items-center justify-center">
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
            <div className="h-14 px-3.5 border-b border-black/10 dark:border-white/10 backdrop-blur-md bg-black/20 flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActivePartner(null)}
                className="ig-tap p-1.5 rounded-full hover:bg-white/10"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="relative shrink-0">
                <Avatar
                  src={activePartner.avatar_url}
                  username={activePartner.username}
                  userId={activePartner.id}
                  hasStory={storyUserIds.has(activePartner.id)}
                  size="sm"
                />
                {isPartnerOnline && (
                  <span
                    title="Online"
                    className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[#0c0e16] pointer-events-none"
                  />
                )}
              </div>

              <Link to={`/profile/${activePartner.username}`} className="min-w-0 flex-1">
                <p className="text-[15px] font-bold truncate">
                  {activePartner.full_name || activePartner.username}
                </p>

                {partnerTyping ? (
                  <p className="text-xs font-semibold text-emerald-400 animate-pulse truncate">
                    Typing...
                  </p>
                ) : isPartnerOnline ? (
                  <p className="text-xs font-semibold text-emerald-400 truncate">
                    Online
                  </p>
                ) : (
                  <p className="text-xs opacity-70 truncate">
                    {formatLastSeen(partnerLastSeen, activePartner.username)}
                  </p>
                )}
              </Link>

              <button
                type="button"
                onClick={() => setChatThemePickerOpen(true)}
                title="Change Chat Theme or Wallpaper"
                className="ig-tap px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 flex items-center gap-1.5 text-xs font-semibold shrink-0"
              >
                <Palette className="w-4 h-4 text-pink-400" />
                <span>{chatCustomBgUrl ? '🖼️' : selectedChatTheme.emoji}</span>
              </button>
            </div>

            {/* Scrollable Messages Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 overscroll-contain">
              {loadingMessages ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-ig-blue" />
                </div>
              ) : messages.length === 0 ? (
                <div className="py-16 text-center space-y-1.5">
                  <p className="text-base font-semibold">Say hi to @{activePartner.username} 👋</p>
                  <p className="text-xs opacity-70">
                    Press & hold any message to react, reply, copy, or unsend.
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
                      onTouchStart={() => startLongPress(m)}
                      onTouchEnd={cancelLongPress}
                      onTouchMove={cancelLongPress}
                      onMouseDown={() => startLongPress(m)}
                      onMouseUp={cancelLongPress}
                      onMouseLeave={cancelLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setShowAllEmojis(false);
                        setLongPressMsg(m);
                      }}
                      className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-1 select-none`}
                    >
                      {m.reply_to_text && (
                        <div
                          className={`text-xs opacity-75 flex flex-col ${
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
                          <div className="mt-0.5 px-3.5 py-1.5 rounded-2xl bg-black/25 text-[13px] max-w-[240px] truncate border-l-2 border-ig-blue">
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
                          <span className="text-xs opacity-75 px-1">
                            {isMine ? 'Replied to their note' : 'Replied to your note'}
                          </span>
                          <div className="px-4 py-2.5 rounded-2xl bg-black/30 border border-white/10 text-sm space-y-1 max-w-[250px]">
                            {m.note_song_title && (
                              <p className="font-semibold text-ig-blue flex items-center gap-1 truncate">
                                <Music2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {m.note_song_title}
                                  {m.note_song_artist ? ` • ${m.note_song_artist}` : ''}
                                </span>
                              </p>
                            )}
                            {m.note_preview && <p>{m.note_preview}</p>}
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
                        <div className="relative max-w-[245px] rounded-2xl overflow-hidden border border-white/15 bg-black shadow-md group/media">
                          {m.media_type === 'video' ? (
                            <div
                              onClick={() =>
                                setFullScreenMedia({ url: m.media_url, type: 'video' })
                              }
                              className="relative cursor-pointer"
                            >
                              <video
                                src={m.media_url}
                                playsInline
                                muted
                                className="w-full max-h-64 object-cover"
                              />
                              <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                                <div className="w-11 h-11 rounded-full bg-black/60 backdrop-blur-xs flex items-center justify-center text-white">
                                  <Play className="w-5 h-5 fill-white ml-0.5" />
                                </div>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setFullScreenMedia({ url: m.media_url, type: 'image' })
                              }
                              className="block w-full text-left relative cursor-pointer"
                            >
                              <img
                                src={m.media_url}
                                alt="Shared media"
                                className="w-full max-h-64 object-cover hover:opacity-95 transition-opacity"
                              />
                              <span className="absolute bottom-2 right-2 p-1.5 rounded-full bg-black/60 text-white opacity-85">
                                <Maximize2 className="w-3.5 h-3.5" />
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            title="Download to phone"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDownloadMedia(m.media_url, m.media_type);
                            }}
                            className="ig-tap absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-xs"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {showTextBubble && (
                        <div
                          className={`flex items-center gap-1.5 max-w-[84%] ${
                            isMine ? 'flex-row-reverse' : 'flex-row'
                          }`}
                        >
                          <div
                            onDoubleClick={() => handleToggleReaction(m, '❤️')}
                            style={
                              isMine
                                ? { background: effectiveMyBubble }
                                : selectedChatTheme.bubbleTheirs
                                ? { backgroundColor: selectedChatTheme.bubbleTheirs }
                                : undefined
                            }
                            className={`px-4 py-2.5 rounded-2xl text-[15.5px] sm:text-base leading-relaxed font-normal tracking-[0.01em] break-words shadow-sm ${
                              isMine
                                ? 'text-white rounded-br-xs'
                                : selectedChatTheme.bubbleTheirs
                                ? 'rounded-bl-xs border border-black/5 dark:border-white/10'
                                : 'bg-neutral-200/85 dark:bg-[#191c26]/90 backdrop-blur-xs border border-white/10 rounded-bl-xs'
                            }`}
                          >
                            <span>{m.content}</span>
                            {m.is_edited && (
                              <span className="block text-[10px] opacity-70 mt-0.5">
                                (edited)
                              </span>
                            )}
                          </div>

                          {/* Keep Pencil Edit icon right next to user's own message as requested */}
                          {isMine && !String(m.id).startsWith('temp-') && (
                            <button
                              type="button"
                              title="Edit message"
                              onClick={() => {
                                setReplyingTo(null);
                                setEditingMessage(m);
                                setDraft(m.content);
                              }}
                              className="ig-tap p-1.5 rounded-full hover:bg-white/15 opacity-70 hover:opacity-100"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}

                      {m.reaction && (
                        <button
                          type="button"
                          onClick={() => handleToggleReaction(m, m.reaction)}
                          className="ig-tap -mt-1 px-2.5 py-0.5 rounded-full bg-black/30 border border-white/15 text-sm shadow-xs"
                        >
                          {m.reaction}
                        </button>
                      )}

                      {isLatestMsg && m.is_seen && (
                        <span
                          className={`text-[11px] opacity-70 ${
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

              {partnerTyping && (
                <div className="flex items-center gap-2">
                  <Avatar
                    src={activePartner.avatar_url}
                    username={activePartner.username}
                    userId={activePartner.id}
                    size="xs"
                  />
                  <div className="px-4 py-2.5 rounded-2xl bg-black/25 border border-white/10 text-xs flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce" />
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce [animation-delay:150ms]" />
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce [animation-delay:300ms]" />
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {(replyingTo || editingMessage) && (
              <div className="px-4 py-2 bg-black/30 backdrop-blur-md border-t border-white/10 flex items-center justify-between text-xs shrink-0">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-ig-blue">
                    {editingMessage
                      ? 'Editing message'
                      : `Replying to @${replyingTo.senderName}`}
                  </p>
                  <p className="opacity-75 truncate text-sm">
                    {editingMessage ? editingMessage.content : replyingTo.text}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyingTo(null);
                    setEditingMessage(null);
                    if (editingMessage) setDraft('');
                  }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Fixed Bottom Input Bar */}
            <form
              onSubmit={handleSendMessage}
              className="p-2.5 px-3 border-t border-black/10 dark:border-white/10 backdrop-blur-md bg-black/20 flex items-center gap-2 shrink-0"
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
                style={{ background: effectiveMyBubble }}
                className="p-2.5 rounded-full text-white shrink-0 disabled:opacity-45"
              >
                {uploadingMedia ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </button>

              <div className="flex-1 flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/15 border border-white/10 focus-within:border-ig-blue/60">
                <input
                  type="text"
                  placeholder={editingMessage ? 'Edit your message...' : 'Message...'}
                  value={draft}
                  onChange={handleDraftChange}
                  className="flex-1 bg-transparent text-[15.5px] focus:outline-none placeholder:opacity-60"
                />

                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => galleryInputRef.current?.click()}
                  title="Send photo or video from gallery"
                  className="ig-tap opacity-75 hover:opacity-100"
                >
                  <ImageIcon className="w-5 h-5" />
                </button>
              </div>

              <button
                type="submit"
                disabled={!draft.trim() || sending}
                style={{ background: effectiveMyBubble }}
                className="p-2.5 rounded-full text-white disabled:opacity-40 shrink-0"
              >
                {editingMessage ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              </button>
            </form>
          </>
        )}
      </div>

      {/* Instagram-Style Long-Press Message Overlay (Emoji Bar + '+' More Emojis + Reply / Copy / Unsend) */}
      {longPressMsg && (
        <div
          onClick={() => {
            setLongPressMsg(null);
            setShowAllEmojis(false);
          }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex flex-col items-center justify-center p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs flex flex-col items-center space-y-3"
          >
            {/* Emoji Reaction Pill + '+' Expand Button */}
            <div className="px-3 py-2 rounded-full bg-[#222530] border border-white/15 shadow-2xl flex items-center gap-2">
              {QUICK_REACTIONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => handleToggleReaction(longPressMsg, em)}
                  className="ig-tap text-2xl hover:scale-125 transition-transform"
                >
                  {em}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowAllEmojis((s) => !s)}
                title="More emojis"
                className="ig-tap w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {/* Expanded Emoji Drawer when '+' is clicked */}
            {showAllEmojis && (
              <div className="w-full p-3 rounded-3xl bg-[#222530] border border-white/15 grid grid-cols-8 gap-1.5 shadow-2xl">
                {EXTRA_REACTIONS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => handleToggleReaction(longPressMsg, em)}
                    className="ig-tap text-xl p-1 hover:scale-125 transition-transform"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Selected Message Preview Bubble */}
            {longPressMsg.content && (
              <div
                style={
                  longPressMsg.sender_id === user?.id
                    ? { background: effectiveMyBubble }
                    : undefined
                }
                className={`px-4 py-2.5 rounded-2xl text-[15px] max-w-full break-words shadow-lg ${
                  longPressMsg.sender_id === user?.id
                    ? 'text-white'
                    : 'bg-[#262936] text-white'
                }`}
              >
                {longPressMsg.content}
              </div>
            )}

            {/* Action Menu Card: Time + Reply + Copy + Unsend */}
            <div className="w-60 rounded-3xl bg-[#222530] border border-white/15 text-white overflow-hidden shadow-2xl divide-y divide-white/10">
              <div className="px-4 py-2 text-[11px] font-semibold text-white/60 uppercase tracking-wider">
                {formatMsgTime(longPressMsg.created_at)}
                {longPressMsg.is_edited ? ' • EDITED' : ''}
              </div>

              <button
                type="button"
                onClick={() => {
                  const target = longPressMsg;
                  setLongPressMsg(null);
                  setEditingMessage(null);
                  setReplyingTo({
                    id: target.id,
                    text: target.content || 'Media',
                    senderName:
                      target.sender_id === user?.id
                        ? profile?.username
                        : activePartner?.username,
                  });
                }}
                className="w-full px-4 py-3 text-sm font-medium flex items-center justify-between hover:bg-white/10"
              >
                <span>Reply</span>
                <CornerUpLeft className="w-4 h-4 text-white/80" />
              </button>

              <button
                type="button"
                onClick={() => handleCopyMessage(longPressMsg)}
                className="w-full px-4 py-3 text-sm font-medium flex items-center justify-between hover:bg-white/10"
              >
                <span>Copy</span>
                <Copy className="w-4 h-4 text-white/80" />
              </button>

              {longPressMsg.sender_id === user?.id && (
                <button
                  type="button"
                  onClick={() => handleUnsendMessage(longPressMsg)}
                  className="w-full px-4 py-3 text-sm font-semibold text-ig-red flex items-center justify-between hover:bg-ig-red/15"
                >
                  <span>Unsend</span>
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Photo / Video Lightbox + Download Modal */}
      {fullScreenMedia && (
        <div
          onClick={() => setFullScreenMedia(null)}
          className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between text-white z-10"
          >
            <button
              type="button"
              onClick={() => setFullScreenMedia(null)}
              className="ig-tap p-2.5 rounded-full bg-white/15 hover:bg-white/25"
            >
              <X className="w-5 h-5" />
            </button>

            <button
              type="button"
              disabled={downloadingMedia}
              onClick={() =>
                handleDownloadMedia(fullScreenMedia.url, fullScreenMedia.type)
              }
              className="ig-primary-btn px-4 py-2 rounded-full text-xs font-bold flex items-center gap-2 shadow-lg"
            >
              {downloadingMedia ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Download</span>
            </button>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 flex items-center justify-center overflow-hidden my-3"
          >
            {fullScreenMedia.type === 'video' ? (
              <video
                src={fullScreenMedia.url}
                controls
                autoPlay
                playsInline
                className="max-w-full max-h-[82vh] rounded-2xl object-contain"
              />
            ) : (
              <img
                src={fullScreenMedia.url}
                alt="Full screen preview"
                className="max-w-full max-h-[82vh] rounded-2xl object-contain"
              />
            )}
          </div>
        </div>
      )}

      {/* Per-Chat Theme + Gallery Wallpaper Picker Modal */}
      {chatThemePickerOpen && activePartner && (
        <div
          onClick={() => setChatThemePickerOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#12141f] text-black dark:text-white rounded-3xl border border-ig-borderLight dark:border-white/15 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Palette className="w-5 h-5 text-pink-400" /> Chat Theme & Wallpaper
              </h2>
              <button type="button" onClick={() => setChatThemePickerOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              ref={chatBgInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadChatWallpaper}
              className="hidden"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploadingChatBg}
                onClick={() => chatBgInputRef.current?.click()}
                className="ig-primary-btn flex-1 py-2.5 px-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2"
              >
                {uploadingChatBg ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ImageIcon className="w-4 h-4" />
                )}
                <span>Choose Photo from Gallery 🖼️</span>
              </button>

              {chatCustomBgUrl && (
                <button
                  type="button"
                  onClick={() => handleSelectChatTheme('default')}
                  title="Remove chat wallpaper"
                  className="ig-tap p-2.5 rounded-2xl bg-ig-red/15 text-ig-red"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {CHAT_THEMES.map((ct) => {
                const selected = !chatCustomBgUrl && chatThemeId === ct.id;
                const previewBg = ct.bgStyle || appTheme.bg;
                const previewDark = ct.id === 'default' ? appTheme.isDark : ct.isDark;
                const previewBubble = ct.bubbleMine || appTheme.bubbleMine;

                return (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => handleSelectChatTheme(ct.id)}
                    style={{
                      background: previewBg,
                      color: previewDark ? '#f8fafc' : '#0f172a',
                    }}
                    className={`ig-tap p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${
                      selected
                        ? 'border-ig-blue ring-2 ring-ig-blue/40'
                        : 'border-ig-borderLight dark:border-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        {ct.emoji} {ct.name}
                      </p>
                      <span
                        className="inline-block w-8 h-2 rounded-full mt-1.5"
                        style={{ background: previewBubble }}
                      />
                    </div>
                    {selected && <Check className="w-4 h-4 text-ig-blue shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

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