import { FormEvent, KeyboardEvent, useId, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Check, Eye, EyeOff, Loader2, Lock, User } from 'lucide-react';
import { SignInError } from '../auth/adminAuthService';
import { useAuth } from '../auth/AuthProvider';
import LoginAmbient from './login/LoginAmbient';

export default function LoginPage() {
  const { status, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';

  const usernameId = useId();
  const passwordId = useId();
  const formErrorId = useId();

  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [shake, setShake] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to={from} replace />;
  }

  const busy = isLoading || succeeded;

  const triggerShake = () => {
    setShake(true);
    window.setTimeout(() => setShake(false), 560);
  };

  const handleUsernameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !password) {
      e.preventDefault();
      passwordRef.current?.focus();
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setIsLoading(true);
    try {
      await signIn(username, password);
      setSucceeded(true);
      await new Promise((resolve) => window.setTimeout(resolve, 220));
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof SignInError) {
        setError(err.message);
        if (err.code === 'empty_fields') {
          if (!username.trim()) usernameRef.current?.focus();
          else passwordRef.current?.focus();
        }
      } else {
        setError('เกิดข้อผิดพลาด กรุณาลองใหม่');
      }
      triggerShake();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen min-h-[100dvh] flex-col items-center justify-center bg-[#0B1626] px-4 py-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6">
      <LoginAmbient />

      <main className="relative z-10 w-full max-w-[400px] animate-login-enter">
        <div className={shake ? 'animate-login-shake' : undefined}>
          <section className="rounded-[20px] bg-white p-6 shadow-[0_24px_60px_-15px_rgba(2,6,23,0.65)] ring-1 ring-white/15 sm:p-8">
            <div className="mb-7 flex flex-col items-center text-center">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0F172A] text-white shadow-sm ring-1 ring-[#C5A55A]/45"
                aria-hidden
              >
                <Lock className="h-5 w-5" strokeWidth={2} />
              </div>
              <h1 className="mt-4 text-[22px] font-semibold tracking-tight text-ink">
                เข้าสู่ระบบ
              </h1>
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-4 sm:space-y-5"
              noValidate
              aria-busy={busy}
            >
              <div className="space-y-1.5">
                <label
                  htmlFor={usernameId}
                  className="block text-sm font-medium text-ink"
                >
                  ชื่อผู้ใช้
                </label>
                <div className="group relative">
                  <span
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors duration-200 group-focus-within:text-accent"
                    aria-hidden
                  >
                    <User className="h-[18px] w-[18px]" />
                  </span>
                  <input
                    ref={usernameRef}
                    id={usernameId}
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    placeholder="กรอกชื่อผู้ใช้"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (error) setError('');
                    }}
                    onKeyDown={handleUsernameKeyDown}
                    aria-invalid={!!error}
                    aria-describedby={error ? formErrorId : undefined}
                    disabled={busy}
                    className={`h-12 w-full rounded-xl border bg-slate-50/80 pl-11 pr-3.5 text-base text-ink placeholder:text-slate-400 transition-all duration-200 focus:bg-white focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60 ${
                      error
                        ? 'border-destructive focus:border-destructive focus:ring-red-500/15'
                        : 'border-slate-200 hover:border-slate-300 focus:border-accent focus:ring-sky-600/15'
                    }`}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={passwordId}
                  className="block text-sm font-medium text-ink"
                >
                  รหัสผ่าน
                </label>
                <div className="group relative">
                  <span
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors duration-200 group-focus-within:text-accent"
                    aria-hidden
                  >
                    <Lock className="h-[18px] w-[18px]" />
                  </span>
                  <input
                    ref={passwordRef}
                    id={passwordId}
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    placeholder="กรอกรหัสผ่าน"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    aria-invalid={!!error}
                    aria-describedby={error ? formErrorId : undefined}
                    disabled={busy}
                    className={`h-12 w-full rounded-xl border bg-slate-50/80 pl-11 pr-12 text-base text-ink placeholder:text-slate-400 transition-all duration-200 focus:bg-white focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60 ${
                      error
                        ? 'border-destructive focus:border-destructive focus:ring-red-500/15'
                        : 'border-slate-200 hover:border-slate-300 focus:border-accent focus:ring-sky-600/15'
                    }`}
                  />
                  <button
                    type="button"
                    className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-ink active:bg-slate-200/70 disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={() => setShowPassword((visible) => !visible)}
                    disabled={busy}
                    aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <EyeOff className="h-[18px] w-[18px]" aria-hidden />
                    ) : (
                      <Eye className="h-[18px] w-[18px]" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              {error ? (
                <div
                  id={formErrorId}
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>{error}</span>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={busy}
                className={`mt-1 flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-base font-medium text-white transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-75 ${
                  succeeded
                    ? 'bg-emerald-600 shadow-[0_8px_20px_-6px_rgba(5,150,105,0.55)] focus-visible:ring-emerald-500/25'
                    : 'bg-accent shadow-[0_10px_24px_-8px_rgba(3,105,161,0.6)] hover:bg-sky-800 focus-visible:ring-sky-600/30'
                }`}
              >
                {succeeded ? (
                  <>
                    <Check className="h-[18px] w-[18px]" aria-hidden />
                    เข้าสู่ระบบสำเร็จ
                  </>
                ) : isLoading ? (
                  <>
                    <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden />
                    กำลังเข้าสู่ระบบ…
                  </>
                ) : (
                  'เข้าสู่ระบบ'
                )}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
