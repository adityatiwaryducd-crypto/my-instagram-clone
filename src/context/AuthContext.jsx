import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { supabase, validateUsernameFormat } from '../lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (userId) => {
    if (!userId) {
      setProfile(null);
      return null;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Error fetching profile:', error.message);
      return null;
    }
    setProfile(data);
    return data;
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      try {
        const { data: { session: activeSession }, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!isMounted) return;

        setSession(activeSession);
        setUser(activeSession?.user ?? null);
        if (activeSession?.user) await fetchProfile(activeSession.user.id);
      } catch (err) {
        console.error('Auth init error:', err.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);

      if (newSession?.user) {
        const existing = await fetchProfile(newSession.user.id);
        if (!existing) setTimeout(() => fetchProfile(newSession.user.id), 450);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const checkUsernameAvailable = useCallback(async (rawUsername) => {
    const cleanUsername = rawUsername.trim().toLowerCase();
    const localCheck = validateUsernameFormat(cleanUsername);
    if (!localCheck.valid) return { available: false, reason: localCheck.reason };

    const { data, error } = await supabase.rpc('check_username_available', {
      requested_username: cleanUsername,
    });
    if (error) return { available: false, reason: 'Could not verify username. Check DB setup.' };
    return data;
  }, []);

  const signUp = async ({ email, password, username, fullName }) => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim().toLowerCase();
    const cleanFullName = fullName.trim();

    const availability = await checkUsernameAvailable(cleanUsername);
    if (!availability?.available) {
      throw new Error(availability?.reason || 'Username is not available.');
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: { data: { username: cleanUsername, full_name: cleanFullName } },
    });

    if (error) throw new Error(error.message);

    if (data.session?.user) {
      await fetchProfile(data.session.user.id);
      toast.success(`Welcome to Instagram, @${cleanUsername}!`);
      return { requiresEmailConfirmation: false, data };
    }

    toast.success('Account created! Check your email to confirm.');
    return { requiresEmailConfirmation: true, data };
  };

  const signIn = async ({ email, password }) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) throw new Error(error.message);
    if (data.user) await fetchProfile(data.user.id);
    toast.success('Logged in!');
    return data;
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error(error.message);
      throw error;
    }
    setSession(null);
    setUser(null);
    setProfile(null);
    toast.success('Logged out.');
  };

  const refreshProfile = useCallback(async () => {
    if (!user?.id) return null;
    return fetchProfile(user.id);
  }, [user?.id, fetchProfile]);

  return (
    <AuthContext.Provider
      value={{
        session, user, profile, loading,
        signUp, signIn, signOut, refreshProfile, checkUsernameAvailable,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}