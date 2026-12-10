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

export default function DirectMessagesPage() {
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const bottomRef = useRef(null);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const [users, setUsers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activePartner, setActivePartner] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Reply to a specific message & Reaction Picker
  const [replyingTo, setReplyingTo] = useState(null);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState(null);

  // Full-screen player for Shared Reel inside Chat
  const [playingSharedReel, setPlayingSharedReel] = useState(null);

  useEffect(() => {
    async function loadUsers() {
      if (!user?.id) return;
      const { data } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url')
        .neq('id', user.id)
        .limit(50);

      const list = data || [];
      setUsers(list);

      const preselectUsername = searchParams.get('user');
      if (preselectUsername) {
        const found = list.find(
          (u) => u.username.toLowerCase() === preselectUsername.toLowerCase()
        );
        if (found) setActivePartner(found);
      }
    }
    loadUsers();
  }, [user?.id, searchParams]);

  const loadConversation = useCallback(async () => {
    if (!user?.id || !activePartner?.id) return;
    setLoadingMessages(true);
    const { data, error } = await supabase
      .from('messages')
      .select(
        `
        id,
        sender_id,
        receiver_id,
        content,
        media_url,
        media_type,
        reply_to_id,
        reply_to_text,
        reply_to_sender,
        reaction,
        is_seen,
        note_preview,
        note_song_title,
        note_song_artist,
        shared_reel_id,
        shared_reel_url,
        shared_reel_caption,
        shared_reel_owner,
        created_at
      `
      )
      .or(
        `and(sender_id.eq.${user.id},receiver_id.eq.${activePartner.id}),and(sender_id.eq.${activePartner.id},receiver_id.eq.${user.id})`
      )
      .order('created_at', { ascending: true })
      .limit(120);

    if (!error && data) {
      setMessages(data);

      // Mark unread messages from partner as Seen
      const unreadIds = data
        .filter((m) => m.sender_id === activePartner.id && !m.is_seen)
        .map((m) => m.id);
      if (unreadIds.length > 0) {
        supabase
          .from('messages')
          .update({ is_seen: true })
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
  }, [messages]);

  // Real-time INSERT & UPDATE (for reactions & Seen receipts)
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
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
            if (msg.sender_id === activePartner.id) {
              supabase
                .from('messages')
                .update({ is_seen: true })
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
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    const { data, error } = await supabase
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

    if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast.error(error.message || 'Could not send message.');
    } else if (data) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? data : m)));
    }
    setSending(false);
  };

  // Send Photo or Video from Camera or Gallery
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

  // Find latest message sent by me to show "Seen" beneath it
  const mySentMessages = messages.filter((m) => m.sender_id === user?.id);
  const lastMyMessage = mySentMessages[mySentMessages.length - 1];

  return (
    <div className="w-full max-w-4xl mx-auto h-[calc(100vh-7rem)] md:h-[calc(100vh-2rem)] md:my-4 border-0 sm:border border-ig-borderLight dark:border-white/15 sm:rounded-3xl overflow-hidden flex bg-white dark:bg-[#07080c] shadow-2xl">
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
            filteredUsers.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setActivePartner(u)}
                className={`ig-tap w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-neutral-50 dark:hover:bg-white/5 ${
                  activePartner?.id === u.id ? 'bg-neutral-100 dark:bg-white/10' : ''
                }`}
              >
                <Avatar src={u.avatar_url} username={u.username} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate">{u.full_name || u.username}</p>
                  <p className="text-xs text-ig-mutedDark truncate">
                    @{u.username} • Tap to message
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right Pane: Active Interactive 1-on-1 Chat (No Phone/Video Icons) */}
      <div
        className={`flex-1 flex flex-col ${
          activePartner ? 'flex' : 'hidden md:flex'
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
            {/* Clean Chat Header (Only Back Arrow + Partner Info — No Call/Video Icons) */}
            <div className="h-14 px-4 border-b border-ig-borderLight dark:border-white/10 ig-glass flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActivePartner(null)}
                className="ig-tap p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <Avatar
                src={activePartner.avatar_url}
                username={activePartner.username}
                size="sm"
                to={`/profile/${activePartner.username}`}
              />
              <Link to={`/profile/${activePartner.username}`} className="min-w-0">
                <p className="text-sm font-bold truncate">
                  {activePartner.full_name || activePartner.username}
                </p>
                <p className="text-[11px] text-ig-mutedDark truncate">
                  @{activePartner.username}
                </p>
              </Link>
            </div>

            {/* Messages Thread */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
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

                  const isLastMyMsg = lastMyMessage?.id === m.id;

                  return (
                    <div
                      key={m.id}
                      className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-1`}
                    >
                      {/* Quoted Reply Header ("Replied to you") */}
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

                      {/* Instagram-Style "Replied to your note" Card */}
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

                      {/* Shared Reel Video Card */}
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

                      {/* Camera / Gallery Photo or Video Message */}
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

                      {/* Message Bubble + Hover Reply & Emoji React Buttons */}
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

                          {/* Reply & React Action Buttons */}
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

                      {/* Quick Reaction Bar Popup */}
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

                      {/* Message Reaction Pill (e.g. 👍) */}
                      {m.reaction && (
                        <button
                          type="button"
                          onClick={() => handleToggleReaction(m, m.reaction)}
                          className="ig-tap -mt-1 px-2 py-0.5 rounded-full bg-neutral-200 dark:bg-[#1d202d] border border-white/15 text-xs shadow-xs"
                        >
                          {m.reaction}
                        </button>
                      )}

                      {/* Seen Receipt below last sent message */}
                      {isLastMyMsg && m.is_seen && (
                        <span className="text-[10px] text-ig-mutedDark pr-1">Seen</span>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Active Reply Preview Strip */}
            {replyingTo && (
              <div className="px-4 py-2 bg-neutral-100 dark:bg-white/10 border-t border-white/10 flex items-center justify-between text-xs">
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

            {/* Bottom Input Bar: Blue Camera Button + Message Input + Gallery & Send */}
            <form
              onSubmit={handleSendMessage}
              className="p-3 border-t border-ig-borderLight dark:border-white/10 ig-glass flex items-center gap-2"
            >
              {/* Hidden Camera & Gallery File Inputs */}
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

              {/* Blue Circular Camera Button */}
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
                  onChange={(e) => setDraft(e.target.value)}
                  className="flex-1 bg-transparent text-sm focus:outline-none"
                />

                {/* Gallery Icon */}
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