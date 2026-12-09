import { CheckCircle2, LogOut, Moon, RefreshCw, ShieldCheck, Sun, User } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function PhaseOneDashboard() {
  const { user, profile, signOut, refreshProfile } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshProfile();
    setRefreshing(false);
  };

  return (
    <div className="min-h-screen bg-white dark:bg-black text-black dark:text-white flex flex-col">
      <header className="sticky top-0 z-10 border-b border-ig-borderLight dark:border-ig-borderDark bg-white/90 dark:bg-black/90 backdrop-blur-md">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between">
          <span className="font-logo text-3xl leading-none">Instagram</span>
          <div className="flex items-center gap-2">
            <button onClick={toggleTheme} className="p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-900">
              {isDark ? <Sun className="w-5 h-5 text-yellow-400" /> : <Moon className="w-5 h-5" />}
            </button>
            <button
              onClick={signOut}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-ig-elevated text-xs font-semibold"
            >
              <LogOut className="w-4 h-4" /> Log out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-8 space-y-6">
        <div className="rounded-2xl border border-ig-borderLight dark:border-ig-borderDark bg-neutral-50 dark:bg-ig-surface p-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full ig-story-ring p-[2.5px] shrink-0">
              <div className="w-full h-full rounded-full bg-white dark:bg-black flex items-center justify-center overflow-hidden">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={profile.username} className="w-full h-full object-cover" />
                ) : (
                  <User className="w-8 h-8 text-ig-mutedDark" />
                )}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold truncate">@{profile?.username || 'loading...'}</h1>
                <CheckCircle2 className="w-4 h-4 text-ig-blue shrink-0" />
              </div>
              <p className="text-sm text-ig-mutedLight dark:text-ig-mutedDark truncate">{profile?.full_name}</p>
              <p className="text-xs text-ig-mutedLight dark:text-ig-mutedDark truncate">{user?.email}</p>
            </div>
            <button onClick={handleRefresh} disabled={refreshing} className="p-2 rounded-lg border border-ig-borderLight dark:border-ig-borderDark">
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-semibold text-sm text-emerald-500">Phase 1 Connected Successfully!</p>
            <p className="text-neutral-700 dark:text-neutral-300">
              Aapka Supabase Auth aur Database 100% connect ho gaya hai. Ab Gemini chat mein jakar &quot;Phase 2 code do&quot; bolen.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}