import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Compass,
  Film,
  Heart,
  Home,
  LogOut,
  MessageCircle,
  Moon,
  PlusSquare,
  Sun,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import Avatar from './Avatar';
import CreatePostModal from './CreatePostModal';

export default function AppLayout() {
  const { profile, signOut } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [createOpen, setCreateOpen] = useState(false);
  const [latestCreatedPost, setLatestCreatedPost] = useState(null);

  const navItems = [
    { to: '/', label: 'Home', icon: Home },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/reels', label: 'Reels', icon: Film },
    { to: '/direct', label: 'Messages', icon: MessageCircle },
    { to: '/notifications', label: 'Notifications', icon: Heart },
  ];

  return (
    <div className="min-h-screen bg-white dark:bg-black text-black dark:text-white flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-20 xl:w-60 shrink-0 border-r border-ig-borderLight dark:border-ig-borderDark sticky top-0 h-screen flex-col justify-between px-3 py-6">
        <div className="space-y-6">
          <Link to="/" className="block px-3">
            <span className="hidden xl:inline font-logo text-3xl leading-none">
              Instagram
            </span>
            <span className="xl:hidden font-logo text-2xl leading-none">
              IG
            </span>
          </Link>

          <nav className="space-y-1">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-4 px-3 py-3 rounded-xl transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-900 ${
                    isActive ? 'font-bold' : 'font-normal'
                  }`
                }
              >
                <Icon className="w-6 h-6 shrink-0" />
                <span className="hidden xl:inline text-sm">{label}</span>
              </NavLink>
            ))}

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="w-full flex items-center gap-4 px-3 py-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
            >
              <PlusSquare className="w-6 h-6 shrink-0" />
              <span className="hidden xl:inline text-sm">Create</span>
            </button>

            <NavLink
              to="/profile"
              className={({ isActive }) =>
                `flex items-center gap-4 px-3 py-3 rounded-xl transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-900 ${
                  isActive ? 'font-bold' : 'font-normal'
                }`
              }
            >
              <Avatar
                src={profile?.avatar_url}
                username={profile?.username}
                size="xs"
              />
              <span className="hidden xl:inline text-sm">Profile</span>
            </NavLink>
          </nav>
        </div>

        <div className="space-y-1">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center gap-4 px-3 py-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-900 text-sm"
          >
            {isDark ? (
              <Sun className="w-6 h-6 text-yellow-400 shrink-0" />
            ) : (
              <Moon className="w-6 h-6 shrink-0" />
            )}
            <span className="hidden xl:inline">
              {isDark ? 'Light mode' : 'Dark mode'}
            </span>
          </button>

          <button
            type="button"
            onClick={signOut}
            className="w-full flex items-center gap-4 px-3 py-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-900 text-sm text-ig-red"
          >
            <LogOut className="w-6 h-6 shrink-0" />
            <span className="hidden xl:inline">Log out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 h-14 px-4 border-b border-ig-borderLight dark:border-ig-borderDark bg-white/95 dark:bg-black/95 backdrop-blur-md flex items-center justify-between">
        <Link to="/" className="font-logo text-3xl leading-none">
          Instagram
        </Link>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-900"
          >
            {isDark ? (
              <Sun className="w-5 h-5 text-yellow-400" />
            ) : (
              <Moon className="w-5 h-5" />
            )}
          </button>
          <Link to="/notifications" className="p-1.5">
            <Heart className="w-6 h-6" />
          </Link>
          <Link to="/direct" className="p-1.5">
            <MessageCircle className="w-6 h-6" />
          </Link>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 pb-16 md:pb-8">
        <Outlet
          context={{
            openCreateModal: () => setCreateOpen(true),
            latestCreatedPost,
          }}
        />
      </main>

      {/* Mobile Bottom Dock */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 border-t border-ig-borderLight dark:border-ig-borderDark bg-white/95 dark:bg-black/95 backdrop-blur-md flex items-center justify-around px-2">
        <NavLink to="/" end className="p-2">
          {({ isActive }) => (
            <Home className={`w-6 h-6 ${isActive ? 'stroke-[2.5]' : ''}`} />
          )}
        </NavLink>
        <NavLink to="/explore" className="p-2">
          {({ isActive }) => (
            <Compass className={`w-6 h-6 ${isActive ? 'stroke-[2.5]' : ''}`} />
          )}
        </NavLink>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          aria-label="Create post"
          className="p-2"
        >
          <PlusSquare className="w-6 h-6" />
        </button>
        <NavLink to="/reels" className="p-2">
          {({ isActive }) => (
            <Film className={`w-6 h-6 ${isActive ? 'stroke-[2.5]' : ''}`} />
          )}
        </NavLink>
        <NavLink to="/profile" className="p-2">
          <Avatar
            src={profile?.avatar_url}
            username={profile?.username}
            size="xs"
          />
        </NavLink>
      </nav>

      {/* Create Post Modal */}
      <CreatePostModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onPostCreated={(newPost) => setLatestCreatedPost(newPost)}
      />
    </div>
  );
}
