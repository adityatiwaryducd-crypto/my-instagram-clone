import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Loader2, Moon, Sun, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { validateUsernameFormat } from '../lib/supabase';

export default function SignupPage() {
  const { signUp, checkUsernameAvailable } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState('idle');
  const [usernameFeedback, setUsernameFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const clean = username.trim().toLowerCase();
    if (!clean) {
      setUsernameStatus('idle');
      setUsernameFeedback('');
      return;
    }

    const formatCheck = validateUsernameFormat(clean);
    if (!formatCheck.valid) {
      setUsernameStatus('unavailable');
      setUsernameFeedback(formatCheck.reason);
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    setUsernameFeedback('Checking availability...');

    const timer = setTimeout(async () => {
      const result = await checkUsernameAvailable(clean);
      if (cancelled) return;
      if (result?.available) {
        setUsernameStatus('available');
        setUsernameFeedback(result.reason || 'Username is available!');
      } else {
        setUsernameStatus('unavailable');
        setUsernameFeedback(result?.reason || 'Username is already taken.');
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, checkUsernameAvailable]);

  const isFormValid =
    email.trim().includes('@') &&
    fullName.trim().length >= 2 &&
    usernameStatus === 'available' &&
    password.length >= 6;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isFormValid || submitting) return;
    setFormError('');
    setSubmitting(true);
    try {
      const res = await signUp({ email, password, username, fullName });
      if (!res.requiresEmailConfirmation) navigate('/', { replace: true });
    } catch (err) {
      const msg = err.message || 'Could not create account.';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-white dark:bg-black text-black dark:text-white px-4 py-6">
      <div className="w-full max-w-4xl mx-auto flex justify-end">
        <button
          type="button"
          onClick={toggleTheme}
          className="p-2.5 rounded-full border border-ig-borderLight dark:border-ig-borderDark hover:bg-neutral-100 dark:hover:bg-neutral-900"
        >
          {isDark ? <Sun className="w-4 h-4 text-yellow-400" /> : <Moon className="w-4 h-4 text-neutral-700" />}
        </button>
      </div>

      <main className="flex-1 flex items-center justify-center my-6">
        <div className="w-full max-w-[350px] flex flex-col gap-3 animate-fade-in">
          <div className="w-full sm:border border-ig-borderLight dark:border-ig-borderDark rounded-sm px-8 pt-9 pb-8 bg-white dark:bg-black">
            <h1 className="font-logo text-[50px] leading-none text-center mb-3 select-none">Instagram</h1>
            <p className="text-sm font-semibold text-center text-ig-mutedLight dark:text-ig-mutedDark mb-6">
              Sign up to see photos, reels, and stories from your friends.
            </p>

            <form onSubmit={handleSubmit} className="flex flex-col gap-2.5" noValidate>
              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 text-xs rounded-[4px] bg-neutral-50 dark:bg-ig-surface border border-ig-borderLight dark:border-ig-borderDark focus:outline-none focus:border-neutral-500"
              />
              <input
                type="text"
                placeholder="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2.5 text-xs rounded-[4px] bg-neutral-50 dark:bg-ig-surface border border-ig-borderLight dark:border-ig-borderDark focus:outline-none focus:border-neutral-500"
              />

              <div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-ig-mutedDark">@</span>
                  <input
                    type="text"
                    placeholder="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                    className={`w-full pl-7 pr-9 py-2.5 text-xs rounded-[4px] bg-neutral-50 dark:bg-ig-surface border focus:outline-none ${
                      usernameStatus === 'available'
                        ? 'border-emerald-500'
                        : usernameStatus === 'unavailable'
                        ? 'border-ig-red'
                        : 'border-ig-borderLight dark:border-ig-borderDark'
                    }`}
                  />
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                    {usernameStatus === 'checking' && <Loader2 className="w-4 h-4 animate-spin text-ig-mutedDark" />}
                    {usernameStatus === 'available' && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                    {usernameStatus === 'unavailable' && <XCircle className="w-4 h-4 text-ig-red" />}
                  </div>
                </div>
                {usernameFeedback && (
                  <p className={`mt-1 text-[11px] ${usernameStatus === 'available' ? 'text-emerald-500' : usernameStatus === 'unavailable' ? 'text-ig-red' : 'text-ig-mutedDark'}`}>
                    {usernameFeedback}
                  </p>
                )}
              </div>

              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Password (min. 6 characters)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-3 pr-10 py-2.5 text-xs rounded-[4px] bg-neutral-50 dark:bg-ig-surface border border-ig-borderLight dark:border-ig-borderDark focus:outline-none focus:border-neutral-500"
                />
                {password.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                )}
              </div>

              {formError && <p className="text-xs text-ig-red text-center mt-1">{formError}</p>}

              <button
                type="submit"
                disabled={!isFormValid || submitting}
                className="mt-2 w-full py-2 rounded-lg bg-ig-blue hover:bg-ig-blueHover disabled:opacity-45 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                {submitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Creating...</> : 'Sign up'}
              </button>
            </form>
          </div>

          <div className="w-full sm:border border-ig-borderLight dark:border-ig-borderDark rounded-sm py-5 px-6 text-center text-sm bg-white dark:bg-black">
            Have an account?{' '}
            <Link to="/login" className="text-ig-blue font-semibold hover:underline">Log in</Link>
          </div>
        </div>
      </main>
    </div>
  );
}