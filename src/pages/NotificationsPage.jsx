import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Film,
  Heart,
  Loader2,
  MessageCircle,
  Music2,
  Search,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Avatar from '../components/Avatar';

function formatShortTime(dateStr) {
  const diff = Math.max(1, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [myOutgoingFollows, setMyOutgoingFollows] = useState(new Map());
  const [loading, setLoading] = useState(true);

  const [requestsViewOpen, setRequestsViewOpen] = useState(false);
  const [requestSearch, setRequestSearch] = useState('');

  const loadNotifications = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);

    localStorage.setItem('ig_notif_seen_at', new Date().toISOString());

    const [{ data: myPosts }, { data: myStories }, { data: myNotes }, { data: myReels }] =
      await Promise.all([
        supabase.from('posts').select('id, media_urls').eq('user_id', user.id),
        supabase.from('stories').select('id, media_url, media_type').eq('user_id', user.id),
        supabase.from('notes').select('id, content, song_title').eq('user_id', user.id),
        supabase.from('reels').select('id, video_url').eq('user_id', user.id),
      ]);

    const postIds = (myPosts || []).map((p) => p.id);
    const postThumbMap = new Map(
      (myPosts || []).map((p) => [p.id, p.media_urls?.[0] || ''])
    );
    const storyIds = (myStories || []).map((s) => s.id);
    const storyMap = new Map((myStories || []).map((s) => [s.id, s]));
    const noteIds = (myNotes || []).map((n) => n.id);
    const reelIds = (myReels || []).map((r) => r.id);

    const [
      incomingFollowsRes,
      outgoingFollowsRes,
      allProfilesRes,
      likesRes,
      commentsRes,
      storyLikesRes,
      reelLikesRes,
      noteLikesRes,
      noteRepliesRes,
    ] = await Promise.all([
      supabase
        .from('follows')
        .select('id, created_at, follower_id, status')
        .eq('following_id', user.id)
        .order('created_at', { ascending: false })
        .limit(40),
      supabase
        .from('follows')
        .select('following_id, status')
        .eq('follower_id', user.id),
      supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url')
        .neq('id', user.id)
        .limit(40),
      postIds.length
        ? supabase
            .from('likes')
            .select(
              'id, post_id, created_at, user_id, profiles:user_id (id, username, avatar_url)'
            )
            .in('post_id', postIds)
            .neq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(25)
        : Promise.resolve({ data: [] }),
      postIds.length
        ? supabase
            .from('comments')
            .select(
              'id, post_id, content, created_at, user_id, profiles:user_id (id, username, avatar_url)'
            )
            .in('post_id', postIds)
            .neq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(25)
        : Promise.resolve({ data: [] }),
      storyIds.length
        ? supabase
            .from('story_likes')
            .select(
              'id, story_id, created_at, user_id, profiles:user_id (id, username, avatar_url)'
            )
            .in('story_id', storyIds)
            .neq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(25)
        : Promise.resolve({ data: [] }),
      reelIds.length
        ? supabase
            .from('reel_likes')
            .select(
              'id, reel_id, created_at, user_id, profiles:user_id (id, username, avatar_url)'
            )
            .in('reel_id', reelIds)
            .neq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(25)
        : Promise.resolve({ data: [] }),
      noteIds.length
        ? supabase
            .from('note_likes')
            .select(
              'id, note_id, created_at, user_id, profiles:user_id (id, username, avatar_url)'
            )
            .in('note_id', noteIds)
            .neq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(25)
        : Promise.resolve({ data: [] }),
      supabase
        .from('note_replies')
        .select(
          'id, content, created_at, sender_id, profiles:sender_id (id, username, avatar_url)'
        )
        .eq('note_owner_id', user.id)
        .neq('sender_id', user.id)
        .order('created_at', { ascending: false })
        .limit(25),
    ]);

    const allProfiles = allProfilesRes.data || [];
    const profileMap = new Map(allProfiles.map((p) => [p.id, p]));

    const outgoingMap = new Map();
    for (const f of outgoingFollowsRes.data || []) {
      outgoingMap.set(f.following_id, f.status || 'accepted');
    }
    setMyOutgoingFollows(outgoingMap);
    setAllUsers(allProfiles);

    const incoming = (incomingFollowsRes.data || []).map((f) => ({
      ...f,
      profiles: profileMap.get(f.follower_id) || {
        id: f.follower_id,
        username: 'user',
      },
    }));

    const pending = incoming.filter((f) => f.status !== 'accepted');
    setPendingRequests(pending);

    const combined = [
      ...incoming.map((f) => ({
        id: `follow-${f.id}`,
        followRowId: f.id,
        type: 'follow',
        actor: f.profiles,
        status: f.status || 'pending',
        created_at: f.created_at,
        text:
          f.status === 'accepted'
            ? 'started following you.'
            : 'requested to follow you.',
      })),
      ...(likesRes.data || []).map((l) => ({
        id: `like-${l.id}`,
        type: 'like',
        actor: l.profiles,
        created_at: l.created_at,
        thumb: postThumbMap.get(l.post_id),
        text: 'liked your post.',
      })),
      ...(commentsRes.data || []).map((c) => ({
        id: `comment-${c.id}`,
        type: 'comment',
        actor: c.profiles,
        created_at: c.created_at,
        thumb: postThumbMap.get(c.post_id),
        text: `commented: "${c.content}"`,
      })),
      ...(reelLikesRes.data || []).map((rl) => ({
        id: `reel-like-${rl.id}`,
        type: 'reel_like',
        actor: rl.profiles,
        created_at: rl.created_at,
        text: 'liked your reel.',
      })),
      ...(storyLikesRes.data || []).map((sl) => {
        const st = storyMap.get(sl.story_id);
        return {
          id: `story-like-${sl.id}`,
          type: 'story_like',
          actor: sl.profiles,
          created_at: sl.created_at,
          thumb: st?.media_type === 'image' ? st?.media_url : '',
          isStoryVideo: st?.media_type === 'video',
          text: 'liked your story.',
        };
      }),
      ...(noteLikesRes.data || []).map((nl) => ({
        id: `note-like-${nl.id}`,
        type: 'note_like',
        actor: nl.profiles,
        created_at: nl.created_at,
        text: 'liked your note.',
      })),
      ...(noteRepliesRes.data || []).map((nr) => ({
        id: `note-reply-${nr.id}`,
        type: 'note_reply',
        actor: nr.profiles,
        created_at: nr.created_at,
        text: `commented on your note: "${nr.content}"`,
      })),
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    setItems(combined);
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  // Accept incoming Follow Request & Follow Back (guaranteed DB update + insert)
  const handleAcceptAndFollowBack = async (requesterProfile, followRowId = null) => {
    if (!user || !requesterProfile?.id) return;

    try {
      if (followRowId) {
        await supabase
          .from('follows')
          .update({ status: 'accepted' })
          .eq('id', followRowId);
      } else {
        await supabase
          .from('follows')
          .update({ status: 'accepted' })
          .match({ follower_id: requesterProfile.id, following_id: user.id });
      }

      // Clean delete + insert for Follow Back so requester's Followers count becomes 1
      await supabase
        .from('follows')
        .delete()
        .match({ follower_id: user.id, following_id: requesterProfile.id });

      const { error } = await supabase.from('follows').insert({
        follower_id: user.id,
        following_id: requesterProfile.id,
        status: 'accepted',
      });

      if (error) throw error;

      setPendingRequests((prev) =>
        prev.filter((r) => r.profiles?.id !== requesterProfile.id)
      );
      setMyOutgoingFollows((prev) => {
        const next = new Map(prev);
        next.set(requesterProfile.id, 'accepted');
        return next;
      });
      setItems((prev) =>
        prev.map((item) =>
          item.type === 'follow' && item.actor?.id === requesterProfile.id
            ? { ...item, status: 'accepted', text: 'started following you.' }
            : item
        )
      );

      toast.success(`Accepted & followed back @${requesterProfile.username}!`);
    } catch (err) {
      toast.error(err.message || 'Could not accept request.');
    }
  };

  // Send Follow Request from Suggested list inside Follow Requests view
  const handleSendFollowRequest = async (targetUser) => {
    if (!user || !targetUser?.id) return;
    const current = myOutgoingFollows.get(targetUser.id);
    if (current) return;

    const next = new Map(myOutgoingFollows);
    next.set(targetUser.id, 'pending');
    setMyOutgoingFollows(next);

    await supabase
      .from('follows')
      .delete()
      .match({ follower_id: user.id, following_id: targetUser.id });

    const { error } = await supabase.from('follows').insert({
      follower_id: user.id,
      following_id: targetUser.id,
      status: 'pending',
    });

    if (error) {
      toast.error(error.message || 'Could not send request.');
    } else {
      toast.success(`Requested to follow @${targetUser.username}`);
    }
  };

  if (requestsViewOpen) {
    const q = requestSearch.trim().toLowerCase();
    const filteredPending = pendingRequests.filter((r) => {
      if (!q) return true;
      return (
        (r.profiles?.username || '').toLowerCase().includes(q) ||
        (r.profiles?.full_name || '').toLowerCase().includes(q)
      );
    });

    const suggestedPeople = allUsers.filter((u) => {
      if (pendingRequests.some((r) => r.profiles?.id === u.id)) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        (u.full_name || '').toLowerCase().includes(q)
      );
    });

    return (
      <div className="w-full max-w-lg mx-auto px-4 pt-4 pb-10 space-y-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setRequestsViewOpen(false)}
            className="ig-tap p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold">Follow requests</h1>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-ig-mutedDark absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search username or display name"
            value={requestSearch}
            onChange={(e) => setRequestSearch(e.target.value)}
            className="w-full pl-10 pr-3 py-2.5 rounded-xl text-xs bg-neutral-100 dark:bg-white/10 focus:outline-none"
          />
        </div>

        {filteredPending.length === 0 ? (
          <p className="py-6 text-center text-xs text-ig-mutedDark">
            No pending follow requests right now.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredPending.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-neutral-50 dark:bg-white/5"
              >
                <Link
                  to={`/profile/${req.profiles?.username}`}
                  className="flex items-center gap-3 min-w-0 flex-1"
                >
                  <Avatar
                    src={req.profiles?.avatar_url}
                    username={req.profiles?.username}
                    size="md"
                  />
                  <div className="min-w-0 text-xs">
                    <p className="font-bold truncate">{req.profiles?.username}</p>
                    <p className="text-ig-mutedDark truncate">
                      {req.profiles?.full_name || 'Requested to follow you'}
                    </p>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => handleAcceptAndFollowBack(req.profiles, req.id)}
                  className="ig-primary-btn px-4 py-2 rounded-xl text-xs font-semibold shrink-0"
                >
                  Follow back
                </button>
              </div>
            ))}
          </div>
        )}

        {suggestedPeople.length > 0 && (
          <div className="pt-3 border-t border-ig-borderLight dark:border-white/10 space-y-3">
            <h2 className="text-sm font-bold">Suggested for you</h2>
            {suggestedPeople.map((person) => {
              const outStatus = myOutgoingFollows.get(person.id);
              return (
                <div
                  key={person.id}
                  className="flex items-center justify-between gap-3 py-1.5"
                >
                  <Link
                    to={`/profile/${person.username}`}
                    className="flex items-center gap-3 min-w-0 flex-1"
                  >
                    <Avatar
                      src={person.avatar_url}
                      username={person.username}
                      size="md"
                    />
                    <div className="min-w-0 text-xs">
                      <p className="font-bold truncate">{person.username}</p>
                      <p className="text-ig-mutedDark truncate">
                        {person.full_name || 'Suggested for you'}
                      </p>
                    </div>
                  </Link>

                  <button
                    type="button"
                    disabled={Boolean(outStatus)}
                    onClick={() => handleSendFollowRequest(person)}
                    className={`px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 ${
                      outStatus
                        ? 'bg-neutral-200 dark:bg-white/10 text-ig-mutedDark'
                        : 'ig-primary-btn'
                    }`}
                  >
                    {outStatus === 'accepted'
                      ? 'Following'
                      : outStatus === 'pending'
                      ? 'Requested'
                      : 'Follow'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-lg mx-auto px-4 pt-5 pb-10">
      <h1 className="text-xl font-bold mb-4">Notifications</h1>

      <button
        type="button"
        onClick={() => setRequestsViewOpen(true)}
        className="ig-tap w-full mb-4 p-3 rounded-2xl border border-ig-borderLight dark:border-white/10 bg-neutral-50 dark:ig-card-glass flex items-center justify-between text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          {pendingRequests[0]?.profiles ? (
            <Avatar
              src={pendingRequests[0].profiles.avatar_url}
              username={pendingRequests[0].profiles.username}
              size="sm"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-ig-blue/15 text-ig-blue flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0 text-xs">
            <p className="font-bold text-sm">Follow requests</p>
            <p className="text-ig-mutedDark truncate">
              {pendingRequests.length > 0
                ? `${pendingRequests[0].profiles?.username}${
                    pendingRequests.length > 1
                      ? ` + ${pendingRequests.length - 1} others`
                      : ''
                  }`
                : 'Approve requests or discover people'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pendingRequests.length > 0 && (
            <span className="w-2.5 h-2.5 rounded-full bg-ig-blue animate-pulse" />
          )}
          <ChevronRight className="w-4 h-4 text-ig-mutedDark" />
        </div>
      </button>

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-ig-blue" />
        </div>
      ) : items.length === 0 ? (
        <div className="py-20 text-center space-y-2">
          <Heart className="w-10 h-10 mx-auto text-ig-mutedDark" />
          <p className="text-base font-semibold">Activity On Your Account</p>
          <p className="text-xs text-ig-mutedDark">
            Likes, comments, note replies, and follow requests will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isAlreadyFollowingBack =
              myOutgoingFollows.get(item.actor?.id) === 'accepted';
            const isRequestedBack =
              myOutgoingFollows.get(item.actor?.id) === 'pending';

            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 py-2 border-b border-ig-borderLight/50 dark:border-white/10"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <Avatar
                    src={item.actor?.avatar_url}
                    username={item.actor?.username}
                    size="sm"
                    to={`/profile/${item.actor?.username}`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs leading-relaxed break-words">
                      <span className="font-bold mr-1">
                        {item.actor?.username || 'user'}
                      </span>
                      <span>{item.text}</span>
                      <span className="text-ig-mutedDark ml-1.5">
                        {formatShortTime(item.created_at)}
                      </span>
                    </p>

                    {(item.type === 'comment' || item.type === 'note_reply') && (
                      <div className="flex items-center gap-4 mt-1 text-[11px] font-semibold text-ig-mutedDark">
                        <Link
                          to={`/direct?user=${item.actor?.username}`}
                          className="hover:text-ig-blue flex items-center gap-1"
                        >
                          <Heart className="w-3 h-3" /> Reply
                        </Link>
                        <Link
                          to={`/direct?user=${item.actor?.username}`}
                          className="hover:text-ig-blue"
                        >
                          Message
                        </Link>
                      </div>
                    )}
                  </div>
                </div>

                {item.type === 'follow' ? (
                  <button
                    type="button"
                    disabled={isAlreadyFollowingBack || isRequestedBack}
                    onClick={() =>
                      handleAcceptAndFollowBack(item.actor, item.followRowId)
                    }
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 ${
                      isAlreadyFollowingBack
                        ? 'bg-neutral-200 dark:bg-white/10 text-ig-mutedDark flex items-center gap-1'
                        : isRequestedBack
                        ? 'bg-neutral-200 dark:bg-white/10 text-ig-mutedDark flex items-center gap-1'
                        : 'ig-primary-btn'
                    }`}
                  >
                    {isAlreadyFollowingBack ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" /> Following
                      </>
                    ) : isRequestedBack ? (
                      <>
                        <Clock className="w-3.5 h-3.5" /> Requested
                      </>
                    ) : (
                      'Follow back'
                    )}
                  </button>
                ) : item.thumb ? (
                  <img
                    src={item.thumb}
                    alt=""
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <span
                    className={`p-2 rounded-full shrink-0 ${
                      item.type === 'story_like'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : item.type === 'note_like' || item.type === 'note_reply'
                        ? 'bg-purple-500/15 text-purple-400'
                        : 'bg-ig-blue/15 text-ig-blue'
                    }`}
                  >
                    {item.type === 'story_like' ? (
                      item.isStoryVideo ? (
                        <Film className="w-4 h-4" />
                      ) : (
                        <Heart className="w-4 h-4 fill-emerald-400" />
                      )
                    ) : item.type === 'note_like' || item.type === 'note_reply' ? (
                      <Music2 className="w-4 h-4" />
                    ) : (
                      <MessageCircle className="w-4 h-4" />
                    )}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}