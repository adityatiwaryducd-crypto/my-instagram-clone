import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Heart,
  Loader2,
  Music2,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Avatar from './Avatar';

export default function NotesBar() {
  const { user, profile } = useAuth();
  const audioRef = useRef(null);

  const [notes, setNotes] = useState([]);
  const [storyUserIds, setStoryUserIds] = useState(new Set());
  const [composerOpen, setComposerOpen] = useState(false);
  const [activeNote, setActiveNote] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const [noteText, setNoteText] = useState('');
  const [musicQuery, setMusicQuery] = useState('');
  const [tracks, setTracks] = useState([]);
  const [searchingTracks, setSearchingTracks] = useState(false);
  const [selectedSong, setSelectedSong] = useState(null);
  const [playingId, setPlayingId] = useState(null);
  const [savingNote, setSavingNote] = useState(false);

  const loadNotes = useCallback(async () => {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [{ data }, { data: activeStories }] = await Promise.all([
      supabase
        .from('notes')
        .select(
          `
          id,
          user_id,
          content,
          song_title,
          song_artist,
          song_url,
          created_at,
          profiles:user_id (id, username, full_name, avatar_url),
          note_likes (user_id)
        `
        )
        .gt('created_at', since24h)
        .order('created_at', { ascending: false }),
      supabase
        .from('stories')
        .select('user_id')
        .gt('created_at', since24h),
    ]);

    if (data) setNotes(data);
    if (activeStories) {
      setStoryUserIds(new Set(activeStories.map((s) => s.user_id)));
    }
  }, []);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setPlayingId(null);
  };

  useEffect(() => {
    return () => stopAudio();
  }, []);

  const searchSongs = async (term) => {
    setSearchingTracks(true);
    try {
      const q = encodeURIComponent(term.trim() || 'arijit singh');
      const res = await fetch(
        `https://itunes.apple.com/search?term=${q}&media=music&entity=song&limit=8`
      );
      const json = await res.json();
      setTracks(
        (json.results || [])
          .filter((r) => r.previewUrl)
          .map((r) => ({
            id: String(r.trackId),
            title: r.trackName,
            artist: r.artistName,
            previewUrl: r.previewUrl,
          }))
      );
    } catch {
      // ignore offline
    } finally {
      setSearchingTracks(false);
    }
  };

  const toggleAudioPreview = (id, url) => {
    if (!url) return;
    if (!audioRef.current) audioRef.current = new Audio();
    const audio = audioRef.current;

    if (playingId === id) {
      audio.pause();
      setPlayingId(null);
      return;
    }

    audio.src = url;
    audio.play().catch(() => {});
    setPlayingId(id);
    audio.onended = () => setPlayingId(null);
  };

  const handleSaveNote = async (e) => {
    e.preventDefault();
    if ((!noteText.trim() && !selectedSong) || !user || savingNote) return;

    setSavingNote(true);
    stopAudio();

    try {
      await supabase.from('notes').delete().eq('user_id', user.id);

      const { error } = await supabase.from('notes').insert({
        user_id: user.id,
        content: noteText.trim() || `Listening to ${selectedSong?.title}`,
        song_title: selectedSong?.title || null,
        song_artist: selectedSong?.artist || null,
        song_url: selectedSong?.previewUrl || null,
      });

      if (error) throw error;
      toast.success('Note shared for 24h!');
      setComposerOpen(false);
      setNoteText('');
      setSelectedSong(null);
      loadNotes();
    } catch (err) {
      toast.error(err.message || 'Could not post note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteMyNote = async (noteId) => {
    stopAudio();
    setActiveNote(null);
    await supabase.from('notes').delete().eq('id', noteId);
    toast.success('Note removed');
    loadNotes();
  };

  const handleToggleNoteLike = async (note) => {
    if (!user) return;
    const liked = (note.note_likes || []).some((l) => l.user_id === user.id);

    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== note.id) return n;
        const next = liked
          ? (n.note_likes || []).filter((l) => l.user_id !== user.id)
          : [...(n.note_likes || []), { user_id: user.id }];
        return { ...n, note_likes: next };
      })
    );

    if (activeNote?.id === note.id) {
      setActiveNote((prev) => {
        if (!prev) return null;
        const next = liked
          ? (prev.note_likes || []).filter((l) => l.user_id !== user.id)
          : [...(prev.note_likes || []), { user_id: user.id }];
        return { ...prev, note_likes: next };
      });
    }

    if (liked) {
      await supabase.from('note_likes').delete().match({ note_id: note.id, user_id: user.id });
    } else {
      await supabase.from('note_likes').insert({ note_id: note.id, user_id: user.id });
    }
  };

  const handleSendNoteReply = async (e) => {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean || !activeNote || !user || sendingReply) return;

    setSendingReply(true);
    try {
      await supabase.from('note_replies').insert({
        note_id: activeNote.id,
        note_owner_id: activeNote.user_id,
        sender_id: user.id,
        note_preview: activeNote.content,
        reply_text: clean,
      });

      const { error: msgErr } = await supabase.from('messages').insert({
        sender_id: user.id,
        receiver_id: activeNote.user_id,
        content: clean,
        note_preview: activeNote.content,
        note_song_title: activeNote.song_title || null,
        note_song_artist: activeNote.song_artist || null,
      });

      if (msgErr) {
        await supabase.from('messages').insert({
          sender_id: user.id,
          receiver_id: activeNote.user_id,
          content: `Replied to note ("${activeNote.content}"): ${clean}`,
        });
      }

      toast.success(`Reply sent to @${activeNote.profiles?.username}`);
      setReplyText('');
      stopAudio();
      setActiveNote(null);
    } catch (err) {
      toast.error(err.message || 'Could not send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const myNote = notes.find((n) => n.user_id === user?.id);
  const otherNotes = notes.filter((n) => n.user_id !== user?.id);

  return (
    <>
      <div className="px-3 py-3 border-b border-ig-borderLight dark:border-white/10 overflow-x-auto no-scrollbar flex items-end gap-4">
        {/* Current User Note */}
        <div className="flex flex-col items-center shrink-0 w-20">
          <button
            type="button"
            onClick={() => {
              if (myNote) {
                setActiveNote(myNote);
                if (myNote.song_url) toggleAudioPreview(myNote.id, myNote.song_url);
              } else {
                setComposerOpen(true);
                searchSongs('bollywood chill');
              }
            }}
            className="ig-tap relative mb-1.5 px-2.5 py-1.5 rounded-2xl bg-neutral-100 dark:bg-white/12 border border-ig-borderLight dark:border-white/15 text-[11px] text-center max-w-[84px] shadow-md"
          >
            {myNote ? (
              <div className="space-y-0.5">
                {myNote.song_title && (
                  <p className="text-[10px] font-semibold text-ig-blue flex items-center justify-center gap-0.5 truncate">
                    <Music2 className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{myNote.song_title}</span>
                  </p>
                )}
                <p className="line-clamp-2 leading-tight">{myNote.content}</p>
              </div>
            ) : (
              <span className="text-ig-mutedDark">Note...</span>
            )}
          </button>

          {/* Clicking Profile Icon opens Story (if active) OR Your Profile Page */}
          <div className="relative">
            <Avatar
              src={profile?.avatar_url}
              username={profile?.username}
              userId={user?.id}
              hasStory={storyUserIds.has(user?.id)}
              to="/profile"
              size="md"
            />
            <button
              type="button"
              onClick={() => {
                setComposerOpen(true);
                searchSongs('bollywood chill');
              }}
              title="Leave a note"
              className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-ig-blue text-white flex items-center justify-center ring-2 ring-white dark:ring-[#07080c]"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
          <span className="text-[11px] text-ig-mutedDark mt-1 truncate w-full text-center">
            Your note
          </span>
        </div>

        {/* Friends' Notes */}
        {otherNotes.map((note) => {
          const liked = (note.note_likes || []).some((l) => l.user_id === user?.id);
          const isPlaying = playingId === note.id;
          return (
            <div key={note.id} className="flex flex-col items-center shrink-0 w-20">
              {/* Top Bubble / Song click opens Song & Note Reply Sheet */}
              <button
                type="button"
                onClick={() => {
                  setActiveNote(note);
                  if (note.song_url) toggleAudioPreview(note.id, note.song_url);
                }}
                className="ig-tap relative mb-1.5 px-2.5 py-1.5 rounded-2xl bg-neutral-100 dark:bg-[#191d2b] border border-ig-borderLight dark:border-white/15 text-[11px] text-center max-w-[84px] shadow-md"
              >
                {note.song_title && (
                  <p className="text-[10px] font-semibold text-ig-blue flex items-center justify-center gap-0.5 truncate">
                    <Music2 className={`w-2.5 h-2.5 shrink-0 ${isPlaying ? 'animate-spin' : ''}`} />
                    <span className="truncate">{note.song_title}</span>
                  </p>
                )}
                <p className="line-clamp-2 leading-tight">{note.content}</p>
                {liked && (
                  <span className="absolute -bottom-1.5 -right-1 text-[10px]">❤️</span>
                )}
              </button>

              {/* Bottom Avatar click opens Story (if active) OR User's Profile Page */}
              <Avatar
                src={note.profiles?.avatar_url}
                username={note.profiles?.username}
                userId={note.user_id}
                hasStory={storyUserIds.has(note.user_id)}
                size="md"
              />
              <span className="text-[11px] text-ig-mutedDark mt-1 truncate w-full text-center">
                {note.profiles?.username}
              </span>
            </div>
          );
        })}
      </div>

      {/* Note Composer Modal */}
      {composerOpen && (
        <div
          onClick={() => {
            stopAudio();
            setComposerOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveNote}
            className="w-full max-w-sm bg-white dark:bg-[#12141f] rounded-3xl border border-ig-borderLight dark:border-white/15 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  setComposerOpen(false);
                }}
              >
                <X className="w-5 h-5" />
              </button>
              <h2 className="text-sm font-bold">New Note</h2>
              <button
                type="submit"
                disabled={(!noteText.trim() && !selectedSong) || savingNote}
                className="text-sm font-bold text-ig-blue disabled:opacity-40"
              >
                {savingNote ? 'Sharing...' : 'Share'}
              </button>
            </div>

            <div className="flex flex-col items-center gap-2 pt-2">
              <div className="px-4 py-2.5 rounded-2xl bg-neutral-100 dark:bg-white/10 border border-white/15 text-center max-w-[230px]">
                {selectedSong && (
                  <p className="text-xs font-semibold text-ig-blue flex items-center justify-center gap-1 truncate mb-0.5">
                    <Music2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{selectedSong.title}</span>
                  </p>
                )}
                <input
                  type="text"
                  maxLength={60}
                  placeholder="Share a thought (60 chars)..."
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  className="w-full bg-transparent text-sm text-center focus:outline-none"
                />
              </div>
              <Avatar src={profile?.avatar_url} username={profile?.username} size="lg" />
            </div>

            <div className="space-y-2 pt-2 border-t border-ig-borderLight dark:border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1 text-ig-blue">
                  <Music2 className="w-3.5 h-3.5" /> Attach a Song
                </span>
                {selectedSong && (
                  <button
                    type="button"
                    onClick={() => {
                      stopAudio();
                      setSelectedSong(null);
                    }}
                    className="text-[11px] text-ig-red"
                  >
                    Remove
                  </button>
                )}
              </div>

              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-ig-mutedDark absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search song..."
                    value={musicQuery}
                    onChange={(e) => setMusicQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        searchSongs(musicQuery);
                      }
                    }}
                    className="w-full pl-8 pr-2 py-1.5 rounded-xl text-xs bg-neutral-100 dark:bg-white/5 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => searchSongs(musicQuery)}
                  className="ig-primary-btn px-3 py-1.5 rounded-xl text-xs font-semibold"
                >
                  Find
                </button>
              </div>

              <div className="max-h-32 overflow-y-auto space-y-1">
                {searchingTracks ? (
                  <div className="py-3 flex justify-center">
                    <Loader2 className="w-4 h-4 animate-spin text-ig-blue" />
                  </div>
                ) : (
                  tracks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedSong(t);
                        toggleAudioPreview(t.id, t.previewUrl);
                      }}
                      className={`w-full p-2 rounded-xl flex items-center justify-between text-left text-xs ${
                        selectedSong?.id === t.id
                          ? 'bg-ig-blue/20 border border-ig-blue/40'
                          : 'hover:bg-neutral-100 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{t.title}</p>
                        <p className="text-[10px] text-ig-mutedDark truncate">{t.artist}</p>
                      </div>
                      {playingId === t.id ? (
                        <Pause className="w-3.5 h-3.5 text-ig-blue shrink-0" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-ig-blue shrink-0" />
                      )}
                    </button>
                  ))
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Active Note Viewer + Like + Direct Reply Sheet */}
      {activeNote && (
        <div
          onClick={() => {
            stopAudio();
            setActiveNote(null);
          }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#12141f] rounded-3xl border border-ig-borderLight dark:border-white/15 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Avatar
                  src={activeNote.profiles?.avatar_url}
                  username={activeNote.profiles?.username}
                  userId={activeNote.user_id}
                  hasStory={storyUserIds.has(activeNote.user_id)}
                  size="sm"
                />
                <span className="text-sm font-bold">@{activeNote.profiles?.username}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  setActiveNote(null);
                }}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-neutral-100 dark:bg-white/10 space-y-2 text-center">
              {activeNote.song_title && (
                <button
                  type="button"
                  onClick={() => toggleAudioPreview(activeNote.id, activeNote.song_url)}
                  className="mx-auto px-3 py-1 rounded-full bg-ig-blue/15 text-ig-blue text-xs font-semibold flex items-center gap-1.5"
                >
                  {playingId === activeNote.id ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {activeNote.song_title} • {activeNote.song_artist}
                  </span>
                </button>
              )}
              <p className="text-base font-medium">{activeNote.content}</p>
            </div>

            {activeNote.user_id === user?.id ? (
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-ig-mutedDark">
                  {(activeNote.note_likes || []).length} likes on your note
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteMyNote(activeNote.id)}
                  className="ig-tap px-3 py-1.5 rounded-xl bg-ig-red/15 text-ig-red text-xs font-semibold flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete note
                </button>
              </div>
            ) : (
              <form onSubmit={handleSendNoteReply} className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleToggleNoteLike(activeNote)}
                  className="ig-tap p-2.5 rounded-full bg-neutral-100 dark:bg-white/10"
                >
                  <Heart
                    className={`w-5 h-5 ${
                      (activeNote.note_likes || []).some((l) => l.user_id === user?.id)
                        ? 'text-ig-red fill-ig-red'
                        : ''
                    }`}
                  />
                </button>

                <input
                  type="text"
                  placeholder={`Reply to @${activeNote.profiles?.username}...`}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-full bg-neutral-100 dark:bg-white/10 text-xs focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={!replyText.trim() || sendingReply}
                  className="ig-primary-btn p-2.5 rounded-full disabled:opacity-40"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}