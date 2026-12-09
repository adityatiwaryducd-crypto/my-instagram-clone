import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Film,
  Loader2,
  MessageCircle,
  Play,
  Search,
  Send,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Avatar from '../components/Avatar';
import NotesBar from '../components/NotesBar';

export default function DirectMessagesPage() {
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const bottomRef = useRef(null);

  const [users, setUsers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activePartner, setActivePartner] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [playingSharedReel, setPlayingSharedReel] = useState(null);

  useEffect(() => {
    async function loadUsers() {
      if (!user?.id) return;
      const { data } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url')
        .neq('id', user.id)
        .limit(40);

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
        'id, sender_id, receiver_id, content, shared_reel_id, shared_reel_url, shared_reel_caption, shared_reel_owner, created_at'
      )
      .or(
        `and(sender_id.eq.${user.id},receiver_id.eq.${activePartner.id}),and(sender_id.eq.${activePartner.id},receiver_id.eq.${user.id})`
      )
      .order('created_at', { ascending: true })
      .limit(100);

    if (!error) {
      setMessages(data || []);
    }
    setLoadingMessages(false);
  }, [user?.id, activePartner?.id]);

  useEffect(() => {
    loadConversation();
  }, [loadConversation]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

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
            ((msg.sender_id === user.id &&
              msg.receiver_id === activePartner.id) ||
              (msg.sender_id === activePartner.id &&
                msg.receiver_id === user.id));

          if (isCurrentChat) {
            setMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
            );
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

    setSending(true);
    setDraft('');

    const tempId = `temp-${Date.now()}`;
    const optimistic = {
      id: tempId,
      sender_id: user.id,
      receiver_id: activePartner.id,
      content: clean,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    const { data, error } = await supabase
      .from('messages')
      .insert({
        sender_id: user.id,
        receiver_id: activePartner.id,
        content: clean,
      })
      .select(
        'id, sender_id, receiver_id, content, shared_reel_id, shared_reel_url, shared_reel_caption, shared_reel_owner, created_at'
      )
      .single();

    if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast.error(error.message || 'Failed to send message.');
    } else if (data) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? data : m)));
    }
    setSending(false);
  };

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      (u.full_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-4xl mx-auto h-[calc(100vh-7rem)] md:h-[calc(100vh-2rem)] md:my-4 border-0 sm:border border-ig-borderLight dark:border-ig-borderDark sm:rounded-2xl overflow-hidden flex bg-white dark:bg-black">
      <div
        className={`w-full md:w-80 border-r border-ig-borderLight dark:border-ig-borderDark flex flex-col ${
          activePartner ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="h-14 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between shrink-0">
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
              className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-neutral-100 dark:bg-ig-surface focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-ig-borderLight/50 dark:divide-ig-borderDark/50">
          {filteredUsers.length === 0 ? (
            <p className="py-12 text-center text-xs text-ig-mutedDark px-4">
              No other users yet. Create a second account or invite a friend to
              chat!
            </p>
          ) : (
            filteredUsers.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setActivePartner(u)}
                className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-ig-surface ${
                  activePartner?.id === u.id
                    ? 'bg-neutral-100 dark:bg-ig-elevated'
                    : ''
                }`}
              >
                <Avatar src={u.avatar_url} username={u.username} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate">
                    {u.full_name || u.username}
                  </p>
                  <p className="text-xs text-ig-mutedDark truncate">
                    @{u.username} • Tap to message
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      <div
        className={`flex-1 flex flex-col ${
          activePartner ? 'flex' : 'hidden md:flex'
        }`}
      >
        {!activePartner ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-2">
            <div className="w-16 h-16 rounded-full border-2 border-black dark:border-white flex items-center justify-center">
              <MessageCircle className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-bold">Your Messages</h2>
            <p className="text-xs text-ig-mutedDark max-w-xs">
              Select an account on the left to send messages and share Reels.
            </p>
          </div>
        ) : (
          <>
            <div className="h-14 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActivePartner(null)}
                className="md:hidden p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <Avatar
                src={activePartner.avatar_url}
                username={activePartner.username}
                size="sm"
                to={`/profile/${activePartner.username}`}
              />
              <div>
                <p className="text-sm font-semibold">
                  {activePartner.full_name || activePartner.username}
                </p>
                <p className="text-[11px] text-ig-mutedDark">
                  @{activePartner.username}
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingMessages ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-ig-blue" />
                </div>
              ) : messages.length === 0 ? (
                <div className="py-16 text-center space-y-1">
                  <p className="text-sm font-semibold">
                    Say hi to @{activePartner.username} 👋
                  </p>
                  <p className="text-xs text-ig-mutedDark">
                    Messages & shared reels update in real time.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.sender_id === user?.id;
                  const hasSharedReel = Boolean(m.shared_reel_url);
                  const defaultReelLabel = `Shared a reel by @${
                    m.shared_reel_owner || 'creator'
                  }`;
                  const showCustomCaption =
                    m.content &&
                    (!hasSharedReel || m.content !== defaultReelLabel);

                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${
                        isMine ? 'items-end' : 'items-start'
                      } gap-1`}
                    >
                      {hasSharedReel && (
                        <button
                          type="button"
                          onClick={() => setPlayingSharedReel(m)}
                          className="relative w-48 sm:w-52 aspect-[9/14] rounded-2xl overflow-hidden bg-black border border-ig-borderLight dark:border-ig-borderDark shadow-md group text-left"
                        >
                          <video
                            src={m.shared_reel_url}
                            muted
                            playsInline
                            className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform"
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
                              <p className="text-[11px] line-clamp-1">
                                {m.shared_reel_caption}
                              </p>
                            )}
                            <p className="text-[10px] text-white/75">
                              Tap to watch reel
                            </p>
                          </div>
                        </button>
                      )}

                      {showCustomCaption && (
                        <div
                          className={`max-w-[75%] px-3.5 py-2 rounded-2xl text-sm break-words ${
                            isMine
                              ? 'bg-ig-blue text-white rounded-br-xs'
                              : 'bg-neutral-100 dark:bg-ig-elevated text-black dark:text-white rounded-bl-xs'
                          }`}
                        >
                          {m.content}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSendMessage}
              className="p-3 border-t border-ig-borderLight dark:border-ig-borderDark flex items-center gap-2"
            >
              <input
                type="text"
                placeholder="Message..."
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="flex-1 px-4 py-2.5 rounded-full text-sm bg-neutral-100 dark:bg-ig-surface border border-ig-borderLight dark:border-ig-borderDark focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draft.trim() || sending}
                className="p-2.5 rounded-full bg-ig-blue hover:bg-ig-blueHover disabled:opacity-40 text-white"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </div>

      {playingSharedReel && (
        <div
          onClick={() => setPlayingSharedReel(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[380px] h-[82vh] rounded-2xl overflow-hidden bg-black border border-ig-borderDark flex flex-col justify-between"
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

            <div className="p-3 bg-neutral-950 border-t border-ig-borderDark flex items-center justify-between text-xs text-white">
              <span className="truncate flex-1 pr-2">
                {playingSharedReel.shared_reel_caption || 'Shared Reel'}
              </span>
              {playingSharedReel.shared_reel_id && (
                <Link
                  to={`/reels?reel=${playingSharedReel.shared_reel_id}`}
                  onClick={() => setPlayingSharedReel(null)}
                  className="px-3 py-1.5 rounded-lg bg-ig-blue font-semibold shrink-0"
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
