import { createContext, useContext, useEffect, useState } from 'react';

export const APP_THEMES = [
  {
    id: 'obsidian',
    name: 'Obsidian Dark',
    emoji: '🖤',
    isDark: true,
    bg: '#07080c',
    accent: '#2563eb',
    bubbleMine: 'linear-gradient(135deg, #7c3aed, #2563eb)',
  },
  {
    id: 'love',
    name: 'Love Rose',
    emoji: '❤️',
    isDark: true,
    bg: '#160710',
    accent: '#f43f5e',
    bubbleMine: 'linear-gradient(135deg, #e11d48, #db2777)',
  },
  {
    id: 'happy',
    name: 'Happy Sunshine',
    emoji: '☀️',
    isDark: false,
    bg: '#fffbeb',
    accent: '#f59e0b',
    bubbleMine: 'linear-gradient(135deg, #f59e0b, #ea580c)',
  },
  {
    id: 'ocean',
    name: 'Ocean Breeze',
    emoji: '🌊',
    isDark: true,
    bg: '#04131c',
    accent: '#06b6d4',
    bubbleMine: 'linear-gradient(135deg, #0284c7, #0d9488)',
  },
  {
    id: 'royal',
    name: 'Royal Violet',
    emoji: '👑',
    isDark: true,
    bg: '#0e071c',
    accent: '#a855f7',
    bubbleMine: 'linear-gradient(135deg, #9333ea, #6366f1)',
  },
  {
    id: 'daylight',
    name: 'Clean Light',
    emoji: '✨',
    isDark: false,
    bg: '#ffffff',
    accent: '#0095f6',
    bubbleMine: 'linear-gradient(135deg, #2563eb, #3b82f6)',
  },
];

const ThemeContext = createContext({
  isDark: true,
  appThemeId: 'obsidian',
  appTheme: APP_THEMES[0],
  appCustomBgUrl: '',
  setAppThemeId: () => {},
  setAppCustomBgUrl: () => {},
  toggleTheme: () => {},
});

export function ThemeProvider({ children }) {
  const [appThemeId, setAppThemeId] = useState(() => {
    const saved = localStorage.getItem('ig_app_theme');
    if (saved && APP_THEMES.some((t) => t.id === saved)) return saved;
    const legacy = localStorage.getItem('ig_theme');
    return legacy === 'light' ? 'daylight' : 'obsidian';
  });

  const [appCustomBgUrl, setAppCustomBgUrlState] = useState(
    () => localStorage.getItem('ig_app_custom_bg') || ''
  );

  const appTheme = APP_THEMES.find((t) => t.id === appThemeId) || APP_THEMES[0];
  const isDark = appCustomBgUrl ? true : appTheme.isDark;

  const setAppCustomBgUrl = (url) => {
    const clean = url || '';
    setAppCustomBgUrlState(clean);
    if (clean) {
      localStorage.setItem('ig_app_custom_bg', clean);
    } else {
      localStorage.removeItem('ig_app_custom_bg');
    }
  };

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    document.body.style.backgroundColor = appTheme.bg;
    localStorage.setItem('ig_app_theme', appTheme.id);
    localStorage.setItem('ig_theme', isDark ? 'dark' : 'light');
  }, [appTheme, isDark]);

  const toggleTheme = () => {
    setAppCustomBgUrl('');
    setAppThemeId((prev) => (prev === 'daylight' || prev === 'happy' ? 'obsidian' : 'daylight'));
  };

  return (
    <ThemeContext.Provider
      value={{
        isDark,
        appThemeId,
        appTheme,
        appCustomBgUrl,
        setAppThemeId,
        setAppCustomBgUrl,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}