import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function SplashScreen() {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-white dark:bg-black text-black dark:text-white">
      <div className="w-16 h-16 rounded-2xl ig-story-ring p-[3px] animate-pulse">
        <div className="w-full h-full rounded-[13px] bg-white dark:bg-black flex items-center justify-center">
          <span className="font-logo text-4xl leading-none mt-1">IG</span>
        </div>
      </div>
      <p className="mt-5 text-xs tracking-widest uppercase text-ig-mutedLight dark:text-ig-mutedDark">
        Loading Instagram...
      </p>
    </div>
  );
}

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <SplashScreen />;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  return children;
}

export function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <SplashScreen />;
  if (user) return <Navigate to="/" replace />;
  return children;
}