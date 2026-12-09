import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Moon, Sun } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function LoginPage() {
  const { signIn } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const isFormValid = email.trim().length > 0 && password.length >= 6;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isFormValid || submitting) return;
    setFormError('');
    setSubmitting(true);
    try {
      await signIn({ email, password });
      navigate('/', { replace: true });
    } catch (err) {
      const msg = err.message || 'Invalid email or password.';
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
          aria-label="Toggle Dark/Light Mode"
          className="p-2.5 rounded-full border border-ig-borderLight dark:border-ig-borderDark hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4 text-yellow-400" /> : <Moon className="w-4 h-4 text-neutral-700" />}
        </button>
      </div>

      <main className="flex-1 flex items-center justify-center my-6">
        <div className="w-full max-w-[350px] flex flex-col gap-3 animate-fade-in">
          <div className="w-full sm:border border-ig-borderLight dark:border-ig-borderDark rounded-sm px-8 pt-10 pb-8 bg-white dark:bg-black">
            <h1 className="font-logo text-[52px] leading-none text-center mb-9 select-none">
              Instagram
            </h1>

            <form onSubmit={handleSubmit} className="flex flex-col gap-2.5" noValidate>
              <input
                type="email"
                autoComplete="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (formError) setFormError('');
                }}
                className="w-full px-3 py-2.5 text-xs rounded-[4px] bg-neutral-50 dark:bg-ig-surface border border-ig-borderLight dark:border-ig-borderDark focus:outline-none focus:border-neutral-500"
              />

              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (formError) setFormError('');
                  }}
                  className="w-full pl-3 pr-10 py-2.5 text-xs rounded-[4px] bg-neutral-50 dark:bg-ig-surface border border-ig-borderLight dark:border-ig-borderDark focus:outline-none focus:border-neutral-500"
                />
                {password.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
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
                className="mt-2 w-full py-2 rounded-lg bg-ig-blue hover:bg-ig-blueHover disabled:opacity-45 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                {submitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Logging in...</> : 'Log in'}
              </button>
            </form>
          </div>

          <div className="w-full sm:border border-ig-borderLight dark:border-ig-borderDark rounded-sm py-5 px-6 text-center text-sm bg-white dark:bg-black">
            Don&apos;t have an account?{' '}
            <Link to="/signup" className="text-ig-blue font-semibold hover:underline">
              Sign up
            </Link>
          </div>
        </div>
      </main>

      <footer className="text-center text-xs text-ig-mutedLight dark:text-ig-mutedDark pb-2">
        © {new Date().getFullYear()} Instagram Clone • React + Supabase
      </footer>
    </div>
  );
}