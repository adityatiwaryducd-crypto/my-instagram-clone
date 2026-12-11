import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BellRing,
  Check,
  Compass,
  Film,
  Heart,
  Home,
  Image as ImageIcon,
  Loader2,
  LogOut,
  MessageCircle,
  Palette,
  PlusSquare,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { APP_THEMES, useTheme } from '../context/ThemeContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';
import Avatar from './Avatar';
import CreatePostModal from './CreatePostModal';

// Play a sweet, gentle notification chime using built-in Web Audio API
function playSweetPopupChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [880, 1174.66]; // Soft A5 -> D6 sweet chime
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);

      gain.gain.setValueAtTime(0.001, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.36);
    });
  } catch {
    // Ignore if browser blocks audio before first tap
  }
}

async function triggerDeviceNotification(title, body, url = '/direct') {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          vibrate: [200, 100, 200],
          tag: `ig-${Date.now()}`,
          data: { url },
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/icon-192.png',
    });
  } catch {
    // Ignore if blocked by OS
  }
}

export default function AppLayout() {
  const { user, profile, signOut } = useAuth();
  const { appTheme, appThemeId, setAppThemeId, appCustomBgUrl, setAppCustomBgUrl } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const appBgFileRef = useRef(null);
  const popupTimerRef = useRef(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [uploadingAppBg, setUploadingAppBg] = useState(false);
  const [latestCreatedPost, setLatestCreatedPost] = useState(null);
  const [hasUnreadNotif, setHasUnreadNotif] = useState(false);

  // Glowing Pink Top In-App Popup State (auto-dismisses after 3 seconds)
  const [topPopup, setTopPopup] = useState(null); // { id, username, text, avatarUrl, link, badge }

  const [notifPermission, setNotifPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'granted'
  );

  // Show glowing pink popup from top for 3 seconds + play sweet sound
  const showPinkTopPopup = useCallback(({ username, text, avatarUrl = null, link = '/notifications', badge = '🔔' }) => {
    playSweetPopupChime();
    setTopPopup({
      id: Date.now(),
      username: username || 'Instagram',
      text,
      avatarUrl,
      link,
      badge,
    });

    clearTimeout(popupTimerRef.current);
    popupTimerRef.current = setTimeout(() => {
      setTopPopup(null);
    }, 3000);
  }, []);

  useEffect(() => {
    return () => clearTimeout(popupTimerRef.current);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    setNotifPermission(Notification.permission);
    if (Notification.permission === 'default') {
      Notification.requestPermission()
        .then((perm) => setNotifPermission(perm))
        .catch(() => {});
    }
  }, []);

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast.error('Notifications not supported on this device.');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      toast.success('Mobile notifications enabled!');
      showPinkTopPopup({
        username: 'Instagram',
        text: 'Notifications & live alerts are active!',
        link: '/direct',
        badge: '🔔',
      });
      triggerDeviceNotification(
        'Instagram',
        'Notifications are now active on your phone! 🔔',
        '/direct'
      );
    } else {
      toast.error('Please allow Notifications from Phone Settings → Apps → Instagram');
    }
  };

  const handleUploadAppWallpaper = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;

    setUploadingAppBg(true);
    try {
      const { publicUrl } = await uploadMediaToBucket('posts', user.id, file);
      setAppCustomBgUrl(publicUrl);
      toast.success('Custom app wallpaper applied! 🖼️');
    } catch (err) {
      toast.error(err.message || 'Could not upload wallpaper.');
    } finally {
      setUploadingAppBg(false);
    }
  };

  useEffect(() => {
    if (!user?.id) return;

    const pingPresence = () => {
      if (document.visibilityState === 'visible') {
        supabase
          .from('profiles')
          .update({ last_seen: new Date().toISOString() })
          .eq('id', user.id)
          .then(() => {});
      }
    };

    pingPresence();
    const interval = setInterval(pingPresence, 20000);
    document.addEventListener('visibilitychange', pingPresence);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', pingPresence);
    };
  }, [user?.id]);

  const checkUnreadNotifications = useCallback(async () => {
    if (!user?.id) return;

    if (location.pathname === '/notifications') {
      localStorage.setItem('ig_notif_seen_at', new Date().toISOString());
      setHasUnreadNotif(false);
      return;
    }

    const lastSeenStr = localStorage.getItem('ig_notif_seen_at') || '1970-01-01T00:00:00.000Z';
    const lastSeenTime = new Date(lastSeenStr).getTime();

    try {
      const [{ data: myPosts }, { data: myStories }, { data: myNotes }, { data: myReels }] =
        await Promise.all([
          supabase.from('posts').select('id').eq('user_id', user.id),
          supabase.from('stories').select('id').eq('user_id', user.id),
          supabase.from('notes').select('id').eq('user_id', user.id),
          supabase.from('reels').select('id').eq('user_id', user.id),
        ]);

      const postIds = (myPosts || []).map((p) => p.id);
      const storyIds = (myStories || []).map((s) => s.id);
      const noteIds = (myNotes || []).map((n) => n.id);
      const reelIds = (myReels || []).map((r) => r.id);

      const checks = await Promise.allSettled([
        supabase
          .from('follows')
          .select('created_at')
          .eq('following_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1),
        supabase
          .from('note_replies')
          .select('created_at')
          .eq('note_owner_id', user.id)
          .neq('sender_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1),
        postIds.length
          ? supabase
              .from('likes')
              .select('created_at')
              .in('post_id', postIds)
              .neq('user_id', user.id)
              .order('created_at', { ascending: false })
              .limit(1)
          : Promise.resolve({ data: [] }),
        postIds.length
          ? supabase
              .from('comments')
              .select('created_at')
              .in('post_id', postIds)
              .neq('user_id', user.id)
              .order('created_at', { ascending: false })
              .limit(1)
          : Promise.resolve({ data: [] }),
        reelIds.length
          ? supabase
              .from('reel_likes')
              .select('created_at')
              .in('reel_id', reelIds)
              .neq('user_id', user.id)
              .order('created_at', { ascending: false })
              .limit(1)
          : Promise.resolve({ data: [] }),
        storyIds.length
          ? supabase
              .from('story_likes')
              .select('created_at')
              .in('story_id', storyIds)
              .neq('user_id', user.id)
              .order('created_at', { ascending: false })
              .limit(1)
          : Promise.resolve({ data: [] }),
        noteIds.length
          ? supabase
              .from('note_likes')
              .select('created_at')
              .in('note_id', noteIds)
              .neq('user_id', user.id)
              .order('created_at', { ascending: false })
              .limit(1)
          : Promise.resolve({ data: [] }),
      ]);

      let foundNew = false;
      for (const res of checks) {
        if (res.status === 'fulfilled' && res.value?.data?.[0]?.created_at) {
          const t = new Date(res.value.data[0].created_at).getTime();
          if (t > lastSeenTime) {
            foundNew = true;
            break;
          }
        }
      }
      setHasUnreadNotif(foundNew);
    } catch {
      // ignore transient errors
    }
  }, [user?.id, location.pathname]);

  useEffect(() => {
    checkUnreadNotifications();
  }, [checkUnreadNotifications]);

  // Global Real-time Listener across ALL pages for Glowing Pink Top Popup + Device Alert
  useEffect(() => {
    if (!user?.id) return;

    const fetchSenderProfile = async (senderId) => {
      if (!senderId) return { username: 'Someone', avatar_url: null };
      const { data } = await supabase
        .from('profiles')
        .select('username, avatar_url')
        .eq('id', senderId)
        .single();
      return {
        username: data?.username || 'Someone',
        avatar_url: data?.avatar_url || null,
      };
    };

    const channel = supabase
      .channel(`global-mobile-alerts-${user.id}`)
      // 1. Incoming Direct Messages
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        async (payload) => {
          const msg = payload.new;
          if (msg?.receiver_id === user.id && msg?.sender_id !== user.id) {
            const sender = await fetchSenderProfile(msg.sender_id);
            const previewText = msg.shared_reel_url
              ? 'sent you a reel 🎬'
              : msg.media_url
              ? 'sent you a photo/video 📷'
              : `sent a message: "${msg.content}"`;

            showPinkTopPopup({
              username: `@${sender.username}`,
              text: previewText,
              avatarUrl: sender.avatar_url,
              link: `/direct?user=${sender.username}`,
              badge: '💬',
            });

            triggerDeviceNotification(
              `@${sender.username}`,
              previewText,
              `/direct?user=${sender.username}`
            );
          }
        }
      )
      // 2. Follow Requests
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'follows' },
        async (payload) => {
          if (payload.new?.following_id === user.id) {
            if (location.pathname !== '/notifications') {
              setHasUnreadNotif(true);
            }
            const sender = await fetchSenderProfile(payload.new.follower_id);
            showPinkTopPopup({
              username: `@${sender.username}`,
              text: 'requested to follow you',
              avatarUrl: sender.avatar_url,
              link: '/notifications',
              badge: '👤',
            });
            triggerDeviceNotification(
              'New Follow Request',
              `@${sender.username} requested to follow you.`,
              '/notifications'
            );
          }
        }
      )
      // 3. Note Replies
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'note_replies' },
        async (payload) => {
          if (payload.new?.note_owner_id === user.id && payload.new?.sender_id !== user.id) {
            if (location.pathname !== '/notifications') {
              setHasUnreadNotif(true);
            }
            const sender = await fetchSenderProfile(payload.new.sender_id);
            showPinkTopPopup({
              username: `@${sender.username}`,
              text: `replied to your note: "${payload.new.reply_text || payload.new.content || ''}"`,
              avatarUrl: sender.avatar_url,
              link: `/direct?user=${sender.username}`,
              badge: '🎵',
            });
          }
        }
      )
      // 4. Note Likes
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'note_likes' },
        async (payload) => {
          const like = payload.new;
          if (!like || like.user_id === user.id) return;
          const { data: noteRow } = await supabase
            .from('notes')
            .select('user_id')
            .eq('id', like.note_id)
            .maybeSingle();

          if (noteRow?.user_id === user.id) {
            setHasUnreadNotif(true);
            const sender = await fetchSenderProfile(like.user_id);
            showPinkTopPopup({
              username: `@${sender.username}`,
              text: 'liked your note ❤️',
              avatarUrl: sender.avatar_url,
              link: '/notifications',
              badge: '❤️',
            });
          }
        }
      )
      // 5. Post Likes
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'likes' },
        async (payload) => {
          const like = payload.new;
          if (!like || like.user_id === user.id) return;
          const { data: postRow } = await supabase
            .from('posts')
            .select('user_id')
            .eq('id', like.post_id)
            .maybeSingle();

          if (postRow?.user_id === user.id) {
            setHasUnreadNotif(true);
            const sender = await fetchSenderProfile(like.user_id);
            showPinkTopPopup({
              username: `@${sender.username}`,
              text: 'liked your post ❤️',
              avatarUrl: sender.avatar_url,
              link: '/notifications',
              badge: '❤️',
            });
          }
        }
      )
      // 6. Post Comments
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'comments' },
        async (payload) => {
          const comment = payload.new;
          if (!comment || comment.user_id === user.id) return;
          const { data: postRow } = await supabase
            .from('posts')
            .select('user_id')
            .eq('id', comment.post_id)
            .maybeSingle();

          if (postRow?.user_id === user.id) {
            setHasUnreadNotif(true);
            const sender = await fetchSenderProfile(comment.user_id);
            showPinkTopPopup({
              username: `@${sender.username}`,
              text: `commented on your post: "${comment.content || ''}"`,
              avatarUrl: sender.avatar_url,
              link: '/notifications',
              badge: '💬',
            });
          }
        }
      )
      // 7. Reel Likes
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'reel_likes' },
        async (payload) => {
          const like = payload.new;
          if (!like || like.user_id === user.id) return;
          const { data: reelRow } = await supabase
            .from('reels')
            .select('user_id')
            .eq('id', like.reel_id)
            .maybeSingle();

          if (reelRow?.user_id === user.id) {
            setHasUnreadNotif(true);
            const sender = await fetchSenderProfile(like.user_id);
            showPinkTopPopup({
              username: `@${sender.username}`,
              text: 'liked your reel ❤️',
              avatarUrl: sender.avatar_url,
              link: '/notifications',
              badge: '🎬',
            });
          }
        }
      )
      // 8. Reel Comments
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'reel_comments' },
        async (payload) => {
          const comment = payload.new;
          if (!comment || comment.user_id === user.id) return;
          const { data: reelRow } = await supabase
            .from('reels')
            .select('user_id')
            .eq('id', comment.reel_id)
            .maybeSingle();

          if (reelRow?.user_id === user.id) {
            setHasUnreadNotif(true);
            const sender = await fetchSenderProfile(comment.user_id);
            showPinkTopPopup({
              username: `@${sender.username}`,
              text: `commented on your reel: "${comment.content || ''}"`,
              avatarUrl: sender.avatar_url,
              link: '/notifications',
              badge: '🎬',
            });
          }
        }
      )
      // 9. Story Likes
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'story_likes' },
        async (payload) => {
          const like = payload.new;
          if (!like || like.user_id === user.id) return;
          const { data: storyRow } = await supabase
            .from('stories')
            .select('user_id')
            .eq('id', like.story_id)
            .maybeSingle();

          if (storyRow?.user_id === user.id) {
            setHasUnreadNotif(true);
            const sender = await fetchSenderProfile(like.user_id);
            showPinkTopPopup({
              username: `@${sender.username}`,
              text: 'liked your story ❤️',
              avatarUrl: sender.avatar_url,
              link: '/notifications',
              badge: '✨',
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, location.pathname, showPinkTopPopup]);

  const navLinkClass = ({ isActive }) =>
    `ig-tap flex items-center gap-3.5 px-3.5 py-3 rounded-2xl text-sm transition-all ${
      isActive
        ? 'font-bold bg-neutral-200/70 dark:bg-white/15 text-black dark:text-white shadow-xs'
        : 'font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/40 dark:hover:bg-white/10'
    }`;

  const appContainerStyle = appCustomBgUrl
    ? {
        backgroundImage: `linear-gradient(rgba(7, 8, 12, 0.72), rgba(7, 8, 12, 0.78)), url(${appCustomBgUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed',
      }
    : { backgroundColor: appTheme.bg };

  return (
    <div
      style={appContainerStyle}
      className="min-h-screen w-full max-w-[100vw] overflow-x-hidden text-black dark:text-slate-100 transition-all duration-300"
    >
      {/* Glowing Attractive Light-Pink Top Notification Popup (Auto-closes in 3s) */}
      {topPopup && (
        <div
          key={topPopup.id}
          onClick={() => {
            const target = topPopup.link || '/notifications';
            setTopPopup(null);
            navigate(target);
          }}
          style={{
            background:
              'linear-gradient(135deg, rgba(255, 228, 240, 0.96), rgba(251, 207, 232, 0.96) 55%, rgba(244, 114, 182, 0.94))',
            boxShadow:
              '0 10px 30px -4px rgba(244, 114, 182, 0.65), 0 0 18px rgba(236, 72, 153, 0.5)',
          }}
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[10000] w-[92%] max-w-sm px-3.5 py-2.5 rounded-2xl border border-pink-300 text-[#3b0722] flex items-center gap-3 cursor-pointer transition-all duration-300 animate-bounce"
        >
          <div className="relative shrink-0">
            {topPopup.avatarUrl ? (
              <img
                src={topPopup.avatarUrl}
                alt=""
                className="w-10 h-10 rounded-full object-cover ring-2 ring-pink-500"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-pink-500 to-rose-500 text-white font-bold text-sm flex items-center justify-center ring-2 ring-pink-300">
                {topPopup.badge}
              </div>
            )}
            <span className="absolute -bottom-1 -right-1 text-xs">{topPopup.badge}</span>
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold text-[#831843] flex items-center gap-1 truncate">
              <Sparkles className="w-3 h-3 text-pink-600 shrink-0" />
              <span className="truncate">{topPopup.username}</span>
            </p>
            <p className="text-[13px] font-semibold text-[#500724] leading-snug line-clamp-2">
              {topPopup.text}
            </p>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setTopPopup(null);
            }}
            className="p-1 rounded-full bg-pink-500/15 hover:bg-pink-500/25 text-[#831843] shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex fixed left-0 top-0 bottom-0 w-64 border-r border-ig-borderLight dark:border-white/10 ig-glass px-4 py-6 flex-col justify-between z-30">
        <div className="space-y-6">
          <Link
            to="/"
            className="block px-3 text-2xl font-bold tracking-tight italic bg-gradient-to-r from-pink-500 via-purple-500 to-indigo-400 bg-clip-text text-transparent"
          >
            Instagram
          </Link>

          <nav className="space-y-1.5">
            <NavLink to="/" end className={navLinkClass}>
              <Home className="w-6 h-6" />
              <span>Home</span>
            </NavLink>

            <NavLink to="/explore" className={navLinkClass}>
              <Compass className="w-6 h-6" />
              <span>Explore</span>
            </NavLink>

            <NavLink to="/reels" className={navLinkClass}>
              <Film className="w-6 h-6" />
              <span>Reels</span>
            </NavLink>

            <NavLink to="/direct" className={navLinkClass}>
              <MessageCircle className="w-6 h-6" />
              <span>Messages</span>
            </NavLink>

            <NavLink to="/notifications" className={navLinkClass}>
              <div className="relative">
                <Heart className="w-6 h-6" />
                {hasUnreadNotif && (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-ig-red ring-2 ring-white dark:ring-[#0c0e16] animate-pulse" />
                )}
              </div>
              <span>Notifications</span>
            </NavLink>

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="ig-tap w-full flex items-center gap-3.5 px-3.5 py-3 rounded-2xl text-sm font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/40 dark:hover:bg-white/10"
            >
              <PlusSquare className="w-6 h-6 text-ig-blue" />
              <span>Create</span>
            </button>

            <NavLink to="/profile" className={navLinkClass}>
              <Avatar
                src={profile?.avatar_url}
                username={profile?.username}
                size="xs"
                disableStoryClick
                to="/profile"
              />
              <span>Profile</span>
            </NavLink>
          </nav>
        </div>

        <div className="space-y-1.5 pt-4 border-t border-ig-borderLight dark:border-white/10">
          {notifPermission !== 'granted' && (
            <button
              type="button"
              onClick={handleEnableNotifications}
              className="ig-tap w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-ig-blue hover:bg-ig-blue/10"
            >
              <BellRing className="w-5 h-5" />
              <span>Enable Alerts</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setThemeModalOpen(true)}
            className="ig-tap w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-2xl text-sm font-medium hover:bg-neutral-200/50 dark:hover:bg-white/10"
          >
            <Palette className="w-5 h-5 text-pink-400" />
            <span>App Theme ({appCustomBgUrl ? '🖼️' : appTheme.emoji})</span>
          </button>

          <button
            type="button"
            onClick={signOut}
            className="ig-tap w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-ig-red hover:bg-ig-red/10"
          >
            <LogOut className="w-5 h-5" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 w-full h-14 px-4 border-b border-ig-borderLight dark:border-white/10 ig-glass flex items-center justify-between">
        <Link to="/" className="text-2xl font-bold tracking-tight italic">
          Instagram
        </Link>

        <div className="flex items-center gap-2">
          {notifPermission !== 'granted' && (
            <button
              type="button"
              onClick={handleEnableNotifications}
              title="Allow Push Notifications"
              className="ig-tap p-2 rounded-full bg-ig-blue/15 text-ig-blue animate-pulse"
            >
              <BellRing className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setThemeModalOpen(true)}
            aria-label="Choose App Theme"
            title="Change App Theme or Wallpaper"
            className="ig-tap p-2 rounded-full bg-neutral-200/70 dark:bg-white/10 text-pink-500"
          >
            <Palette className="w-5 h-5" />
          </button>

          <Link
            to="/notifications"
            aria-label="Notifications"
            className="ig-tap relative p-2 rounded-full hover:bg-neutral-200/50 dark:hover:bg-white/10"
          >
            <Heart className="w-6 h-6" />
            {hasUnreadNotif && (
              <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-ig-red ring-2 ring-white dark:ring-[#0c0e16] animate-pulse" />
            )}
          </Link>

          <Link
            to="/direct"
            aria-label="Direct messages"
            className="ig-tap p-2 rounded-full hover:bg-neutral-200/50 dark:hover:bg-white/10"
          >
            <MessageCircle className="w-6 h-6" />
          </Link>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="w-full max-w-full md:pl-64 pb-20 md:pb-8 overflow-x-hidden">
        <Outlet
          context={{
            openCreateModal: () => setCreateOpen(true),
            latestCreatedPost,
          }}
        />
      </main>

      {/* Mobile Floating Glass Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 w-full h-14 px-3 border-t border-ig-borderLight dark:border-white/10 ig-glass flex items-center justify-around">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `ig-tap p-2.5 rounded-2xl ${
              isActive ? 'bg-neutral-200/70 dark:bg-white/15 text-black dark:text-white' : 'text-neutral-500'
            }`
          }
        >
          <Home className="w-6 h-6" />
        </NavLink>

        <NavLink
          to="/explore"
          className={({ isActive }) =>
            `ig-tap p-2.5 rounded-2xl ${
              isActive ? 'bg-neutral-200/70 dark:bg-white/15 text-black dark:text-white' : 'text-neutral-500'
            }`
          }
        >
          <Compass className="w-6 h-6" />
        </NavLink>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          aria-label="Create post"
          className="ig-tap p-2.5 rounded-2xl text-neutral-700 dark:text-neutral-200 hover:bg-white/10"
        >
          <PlusSquare className="w-6 h-6" />
        </button>

        <NavLink
          to="/reels"
          className={({ isActive }) =>
            `ig-tap p-2.5 rounded-2xl ${
              isActive ? 'bg-neutral-200/70 dark:bg-white/15 text-black dark:text-white' : 'text-neutral-500'
            }`
          }
        >
          <Film className="w-6 h-6" />
        </NavLink>

        <NavLink
          to="/profile"
          className={({ isActive }) =>
            `ig-tap p-1.5 rounded-full ${
              isActive ? 'ring-2 ring-ig-blue' : ''
            }`
          }
        >
          <Avatar
            src={profile?.avatar_url}
            username={profile?.username}
            size="xs"
            disableStoryClick
            to="/profile"
          />
        </NavLink>
      </nav>

      {/* Global App Theme + Gallery Wallpaper Picker Modal */}
      {themeModalOpen && (
        <div
          onClick={() => setThemeModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#12141f] text-black dark:text-white rounded-3xl border border-ig-borderLight dark:border-white/15 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Palette className="w-5 h-5 text-pink-400" /> App Theme & Wallpaper
              </h2>
              <button type="button" onClick={() => setThemeModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              ref={appBgFileRef}
              type="file"
              accept="image/*"
              onChange={handleUploadAppWallpaper}
              className="hidden"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploadingAppBg}
                onClick={() => appBgFileRef.current?.click()}
                className="ig-primary-btn flex-1 py-2.5 px-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2"
              >
                {uploadingAppBg ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ImageIcon className="w-4 h-4" />
                )}
                <span>Choose Photo from Gallery 🖼️</span>
              </button>

              {appCustomBgUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAppCustomBgUrl('');
                    toast.success('Custom wallpaper removed');
                  }}
                  title="Remove custom photo"
                  className="ig-tap p-2.5 rounded-2xl bg-ig-red/15 text-ig-red"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {APP_THEMES.map((t) => {
                const selected = !appCustomBgUrl && appThemeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setAppCustomBgUrl('');
                      setAppThemeId(t.id);
                      toast.success(`App theme: ${t.name} ${t.emoji}`);
                    }}
                    className={`ig-tap p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${
                      selected
                        ? 'border-ig-blue ring-2 ring-ig-blue/40'
                        : 'border-ig-borderLight dark:border-white/10'
                    }`}
                    style={{ backgroundColor: t.bg, color: t.isDark ? '#f8fafc' : '#0f172a' }}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        {t.emoji} {t.name}
                      </p>
                      <span
                        className="inline-block w-8 h-2 rounded-full mt-1.5"
                        style={{ background: t.bubbleMine }}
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

      <CreatePostModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onPostCreated={(newPost) => setLatestCreatedPost(newPost)}
      />
    </div>
  );
}