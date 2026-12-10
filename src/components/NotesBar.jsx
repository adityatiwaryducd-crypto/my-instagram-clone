import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { searchOnlineSongs } from '../lib/musicSearch';
import Avatar from './Avatar';

const NOTE_EMOJIS = ['❤️', '🔥', '😂', '😍', '👏'];

export default function NotesBar() {
  const { user, profile } = useAuth();
  const audioRef = useRef(null);

  const [notes, setNotes] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [selectedSong, setSelectedSong] = useState(null);
  const [saving, setSaving] = useState(false);

  const [songSearchOpen, setSongSearchOpen] = useState(false);
  const [songQuery, setSongQuery] = useState('');
  const [songResults, setSongResults] = useState([]);
  const [searchingSongs, setSearchingSongs] = useState(false);
  const [previewPlayingUrl, setPreviewPlayingUrl] = useState('');

  const [viewingNote, setViewingNote] = useState(null);
  const [noteReplyText, setNoteReplyText] = useState('');

  const loadNotes = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('notes')
      .select(
        `
        id,
        user_id,
        content,
        song_title,
        song_artist,
        song_url,
        song_cover,
        created_at,
        expires_at,
        profiles:user_id (id, username, full_name, avatar_url),
        note_likes (
          user_id,
          created_at,
          profiles:user_id (id, username, full_name, avatar_url)
        )
      `
      )
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false });

    if (!error && data) {
      const map = new Map();
      for (const n of data) {
        if (!map.has(n.user_id)) map.set(n.user_id, n);
      }
      setNotes(Array.from(map.values()));
    }
  }, []);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  useEffect(() => {
    if (!songSearchOpen) return;
    const clean = songQuery.trim();
    if (!clean) {
      setSongResults([]);
      return;
    }

    let cancelled = false;
    setSearchingSongs(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchOnlineSongs(clean);
        if (!cancelled) setSongResults(res);
      } catch {
        if (!cancelled) setSongResults([]);
      } finally {
        if (!cancelled) setSearchingSongs(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [songQuery, songSearchOpen]);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPreviewPlayingUrl('');
  };

  const toggleAudioPlay = (url) => {
    if (!url) return;
    if (previewPlayingUrl === url) {
      stopAudio();
      return;
    }
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.src = url;
    audioRef.current.play().catch(() => {});
    setPreviewPlayingUrl(url);
    audioRef.current.onended = () => setPreviewPlayingUrl('');
  };

  const myNote = notes.find((n) => n.user_id === user?.id);
  const otherNotes = notes.filter((n) => n.user_id !== user?.id);

  const openMyNoteModal = () => {
    stopAudio();
    loadNotes();
    setNoteText(myNote?.content || '');
    setSelectedSong(
      myNote?.song_url
        ? {
            title: myNote.song_title,
            artist: myNote.song_artist,
            previewUrl: myNote.song_url,
            cover: myNote.song_cover,
          }
        : null
    );
    setSongSearchOpen(false);
    setSongQuery('');
    setModalOpen(true);
  };

  const openOtherNoteModal = (note) => {
    stopAudio();
    setViewingNote(note);
    setNoteReplyText('');
    if (note.song_url) {
      toggleAudioPlay(note.song_url);
    }
  };

  const handleToggleNoteLike = async (note) => {
    if (!user || !note) return;
    const liked = (note.note_likes || []).some((l) => l.user_id === user.id);

    const updateLikes = (n) => {
      if (n.id !== note.id) return n;
      const nextLikes = liked
        ? (n.note_likes || []).filter((l) => l.user_id !== user.id)
        : [
            ...(n.note_likes || []),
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
      return { ...n, note_likes: nextLikes };
    };

    setNotes((prev) => prev.map(updateLikes));
    setViewingNote((prev) => (prev ? updateLikes(prev) : null));

    if (liked) {
      await supabase.from('note_likes').delete().match({ note_id: note.id, user_id: user.id });
    } else {
      await supabase.from('note_likes').insert({ note_id: note.id, user_id: user.id });
    }
  };

  // Send Note Reply directly to 1-on-1 Chat (with "Replied to your note" card) AND Notifications
  const handleSendNoteReply = async (text) => {
    const clean = text.trim();
    if (!clean || !viewingNote || !user) return;

    const notePreviewText = viewingNote.content || '';
    const [msgRes] = await Promise.all([
      supabase.from('messages').insert({
        sender_id: user.id,
        receiver_id: viewingNote.user_id,
        content: clean,
        note_preview: notePreviewText || null,
        note_song_title: viewingNote.song_title || null,
        note_song_artist: viewingNote.song_artist || null,
      }),
      supabase.from('note_replies').insert({
        note_id: viewingNote.id,
        note_owner_id: viewingNote.user_id,
        sender_id: user.id,
        content: clean,
      }),
    ]);

    if (msgRes.error) {
      toast.error(msgRes.error.message || 'Could not send note reply.');
    } else {
      toast.success(`Replied to @${viewingNote.profiles?.username}'s note!`);
      stopAudio();
      setViewingNote(null);
    }
  };

  const handleSaveNote = async () => {
    if (!user || saving) return;
    if (!noteText.trim() && !selectedSong) {
      toast.error('Write a thought or pick a song first.');
      return;
    }
    setSaving(true);
    try {
      await supabase.from('notes').delete().eq('user_id', user.id);

      const { error } = await supabase.from('notes').insert({
        user_id: user.id,
        content: noteText.trim(),
        song_title: selectedSong?.title || null,
        song_artist: selectedSong?.artist || null,
        song_url: selectedSong?.previewUrl || null,
        song_cover: selectedSong?.cover || null,
      });

      if (error) throw error;

      toast.success('Note shared for 24 hours!');
      stopAudio();
      setModalOpen(false);
      loadNotes();
    } catch (err) {
      toast.error(err.message || 'Could not share note.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = async () => {
    if (!user) return;
    await supabase.from('notes').delete().eq('user_id', user.id);
    toast.success('Note deleted');
    stopAudio();
    setModalOpen(false);
    loadNotes();
  };

  const myNoteLikers = myNote?.note_likes || [];

  return (
    <div className="border-b border-ig-borderLight dark:border-white/10 pb-3 mb-2">
      <div className="flex items-end gap-4 overflow-x-auto no-scrollbar pt-7 px-3">
        <button
          type="button"
          onClick={openMyNoteModal}
          className="ig-tap relative flex flex-col items-center shrink-0"
        >
          <div className="absolute -top-6 z-10 max-w-[96px] px-2.5 py-1 rounded-2xl bg-neutral-100 dark:bg-ig-elevated border border-ig-borderLight dark:border-white/10 shadow-xs text-[10px] leading-tight text-left">
            {myNote ? (
              <div className="space-y-0.5">
                {myNote.song_title && (
                  <p className="font-semibold text-ig-blue flex items-center gap-0.5 truncate">
                    <Music2 className="w-2.5 h-2.5 shrink-0" /> {myNote.song_title}
                  </p>
                )}
                {myNote.content && <p className="truncate">{myNote.content}</p>}
              </div>
            ) : (
              <span className="text-ig-mutedDark">Note...</span>
            )}
          </div>

          <div className="relative">
            <Avatar src={profile?.avatar_url} username={profile?.username} size="lg" />
            <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-ig-blue text-white border-2 border-white dark:border-black flex items-center justify-center">
              <Plus className="w-3 h-3 stroke-[3]" />
            </span>
          </div>
          <span className="text-[11px] text-ig-mutedDark mt-1 max-w-[70px] truncate">
            Your note
          </span>
        </button>

        {otherNotes.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => openOtherNoteModal(n)}
            className="ig-tap relative flex flex-col items-center shrink-0"
          >
            <div className="absolute -top-6 z-10 max-w-[100px] px-2.5 py-1 rounded-2xl bg-neutral-100 dark:bg-ig-elevated border border-ig-borderLight dark:border-white/10 shadow-xs text-[10px] leading-tight text-left">
              {n.song_title && (
                <p className="font-semibold text-ig-blue flex items-center gap-0.5 truncate">
                  <Music2 className="w-2.5 h-2.5 shrink-0" /> {n.song_title}
                </p>
              )}
              {n.content && <p className="truncate">{n.content}</p>}
            </div>

            <Avatar
              src={n.profiles?.avatar_url}
              username={n.profiles?.username}
              size="lg"
              hasStory={Boolean(n.song_url)}
            />
            <span className="text-[11px] mt-1 max-w-[70px] truncate">
              {n.profiles?.username}
            </span>
          </button>
        ))}
      </div>

      {/* View Other User's Note Modal */}
      {viewingNote && (
        <div
          onClick={() => {
            stopAudio();
            setViewingNote(null);
          }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#12141f] rounded-3xl border border-ig-borderLight dark:border-white/15 p-4 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Avatar
                  src={viewingNote.profiles?.avatar_url}
                  username={viewingNote.profiles?.username}
                  size="sm"
                />
                <span className="text-sm font-semibold">
                  @{viewingNote.profiles?.username}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  setViewingNote(null);
                }}
                className="ig-tap"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {viewingNote.content && (
              <p className="p-3 rounded-2xl bg-neutral-100 dark:bg-white/5 text-sm text-center">
                {viewingNote.content}
              </p>
            )}

            {viewingNote.song_url && (
              <div className="p-2.5 rounded-xl bg-ig-blue/10 border border-ig-blue/30 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  <Music2 className="w-4 h-4 text-ig-blue shrink-0" />
                  <span className="font-semibold truncate">
                    {viewingNote.song_title} • {viewingNote.song_artist}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleAudioPlay(viewingNote.song_url)}
                  className="ig-tap p-1.5 rounded-full bg-ig-blue text-white"
                >
                  {previewPlayingUrl === viewingNote.song_url ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <div className="flex gap-2">
                {NOTE_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => handleSendNoteReply(em)}
                    className="ig-tap w-9 h-9 rounded-full bg-neutral-100 dark:bg-white/10 text-base"
                  >
                    {em}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleToggleNoteLike(viewingNote)}
                className="ig-tap flex items-center gap-1 px-3 py-1.5 rounded-full bg-neutral-100 dark:bg-white/10 text-xs font-semibold"
              >
                <Heart
                  className={`w-4 h-4 ${
                    (viewingNote.note_likes || []).some((l) => l.user_id === user?.id)
                      ? 'text-ig-red fill-ig-red'
                      : ''
                  }`}
                />
                <span>{(viewingNote.note_likes || []).length}</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendNoteReply(noteReplyText);
              }}
              className="flex items-center gap-2 pt-2 border-t border-ig-borderLight dark:border-white/10"
            >
              <input
                type="text"
                placeholder={`Reply to @${viewingNote.profiles?.username}...`}
                value={noteReplyText}
                onChange={(e) => setNoteReplyText(e.target.value)}
                className="flex-1 bg-transparent text-xs focus:outline-none"
              />
              <button
                type="submit"
                disabled={!noteReplyText.trim()}
                className="ig-tap text-ig-blue disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Create / View Own Note Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-sm bg-white dark:bg-[#12141f] rounded-3xl border border-ig-borderLight dark:border-white/15 overflow-hidden shadow-2xl">
            <div className="h-12 px-4 border-b border-ig-borderLight dark:border-white/10 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  setModalOpen(false);
                }}
              >
                <X className="w-5 h-5" />
              </button>
              <span className="text-sm font-semibold">
                {myNote ? 'Your Note' : 'New Note'}
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveNote}
                className="text-sm font-semibold text-ig-blue hover:text-ig-blueHover disabled:opacity-45"
              >
                {saving ? 'Sharing...' : myNote ? 'Update' : 'Share'}
              </button>
            </div>

            <div className="p-4 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="flex flex-col items-center pt-1">
                <div className="w-full max-w-[240px] p-3 rounded-2xl bg-neutral-100 dark:bg-white/5 border border-ig-borderLight dark:border-white/10 mb-3">
                  <input
                    type="text"
                    maxLength={60}
                    placeholder="Share a thought..."
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    className="w-full bg-transparent text-xs text-center focus:outline-none"
                  />
                  <p className="text-[10px] text-right text-ig-mutedDark mt-1">
                    {noteText.length}/60
                  </p>
                </div>
                <Avatar src={profile?.avatar_url} username={profile?.username} size="lg" />
              </div>

              {selectedSong ? (
                <div className="p-2.5 rounded-xl bg-ig-blue/10 border border-ig-blue/30 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {selectedSong.cover && (
                      <img
                        src={selectedSong.cover}
                        alt=""
                        className="w-9 h-9 rounded-lg object-cover shrink-0"
                      />
                    )}
                    <div className="min-w-0 text-xs">
                      <p className="font-semibold truncate">{selectedSong.title}</p>
                      <p className="text-[11px] text-ig-mutedDark truncate">
                        {selectedSong.artist}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => toggleAudioPlay(selectedSong.previewUrl)}
                      className="p-1.5 rounded-full bg-ig-blue text-white"
                    >
                      {previewPlayingUrl === selectedSong.previewUrl ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopAudio();
                        setSelectedSong(null);
                      }}
                      className="p-1.5 text-ig-mutedDark hover:text-ig-red"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSongSearchOpen((o) => !o)}
                  className="ig-tap w-full py-2.5 px-3 rounded-xl border border-ig-borderLight dark:border-white/15 flex items-center justify-center gap-2 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-white/5"
                >
                  <Music2 className="w-4 h-4 text-ig-blue" />
                  <span>Add Music (Bollywood / Hindi / English)</span>
                </button>
              )}

              {songSearchOpen && (
                <div className="space-y-2 border-t border-ig-borderLight dark:border-white/10 pt-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-ig-mutedDark absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search song..."
                      value={songQuery}
                      onChange={(e) => setSongQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-lg text-xs bg-neutral-100 dark:bg-white/5 focus:outline-none"
                    />
                  </div>

                  <div className="max-h-44 overflow-y-auto space-y-1.5">
                    {searchingSongs ? (
                      <div className="py-6 flex justify-center">
                        <Loader2 className="w-5 h-5 animate-spin text-ig-blue" />
                      </div>
                    ) : (
                      songResults.map((song) => (
                        <div
                          key={song.id}
                          className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-white/5 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              stopAudio();
                              setSelectedSong(song);
                              setSongSearchOpen(false);
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                          >
                            <img
                              src={song.cover}
                              alt=""
                              className="w-9 h-9 rounded-md object-cover shrink-0"
                            />
                            <div className="min-w-0 text-xs">
                              <p className="font-semibold truncate">{song.title}</p>
                              <p className="text-[11px] text-ig-mutedDark truncate">
                                {song.artist}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleAudioPlay(song.previewUrl)}
                            className="p-1.5 rounded-full border border-ig-borderLight dark:border-white/15"
                          >
                            {previewPlayingUrl === song.previewUrl ? (
                              <Pause className="w-3.5 h-3.5 text-ig-blue" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {myNote && (
                <div className="pt-3 border-t border-ig-borderLight dark:border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Heart className="w-4 h-4 text-ig-red fill-ig-red" />
                      <span>Liked by</span>
                    </span>
                    <span className="text-[11px] text-ig-mutedDark">
                      {myNoteLikers.length}
                    </span>
                  </div>

                  {myNoteLikers.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-ig-mutedDark bg-neutral-50 dark:bg-white/5 rounded-xl">
                      Abhi tak kisi ne aapke note ko like nahi kiya hai.
                    </p>
                  ) : (
                    <div className="max-h-36 overflow-y-auto space-y-2 pr-1">
                      {myNoteLikers.map((like) => {
                        const liker = like.profiles || {};
                        return (
                          <div
                            key={like.user_id}
                            className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-neutral-50 dark:bg-white/5"
                          >
                            <Link
                              to={`/profile/${liker.username}`}
                              onClick={() => {
                                stopAudio();
                                setModalOpen(false);
                              }}
                              className="flex items-center gap-2.5 min-w-0 flex-1"
                            >
                              <Avatar
                                src={liker.avatar_url}
                                username={liker.username}
                                size="xs"
                              />
                              <div className="min-w-0 text-xs">
                                <p className="font-semibold truncate">
                                  @{liker.username || 'user'}
                                </p>
                                {liker.full_name && (
                                  <p className="text-[10px] text-ig-mutedDark truncate">
                                    {liker.full_name}
                                  </p>
                                )}
                              </div>
                            </Link>

                            <span
                              title="Liked your note"
                              className="p-1.5 rounded-full bg-ig-red/10 shrink-0"
                            >
                              <Heart className="w-4 h-4 text-ig-red fill-ig-red" />
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleDeleteNote}
                    className="w-full pt-1 text-xs font-semibold text-ig-red hover:underline flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete current note
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}