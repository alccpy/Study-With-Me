import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, useAuth } from '../app/AuthContext';
import { Button, Card, TextField } from '../components/ui';
import { validateEmail, validateNewPassword, validatePassword, validateUsername, type FieldError } from '../features/auth/validation';

function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="auth">
      <h1>Study Haven</h1>
      <Card title={title}>{children}</Card>
    </main>
  );
}

/** One line for a failed request that is not tied to a single field. */
const formError = (e: unknown): string => {
  if (e instanceof ApiError) {
    if (e.status === 429) return `Too many attempts. Try again in ${Math.max(1, Math.ceil((e.retryAfter ?? 60) / 60))} minute(s).`;
    return e.message;
  }
  return 'Something went wrong. Please try again.';
};

function Splash() { return <main className="auth"><p role="status">Loading…</p></main>; }

export function Login() {
  const { status, login } = useAuth();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<{ email: FieldError; password: FieldError }>({ email: null, password: null });
  const [problem, setProblem] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [resent, setResent] = useState(false);
  const { resendVerification } = useAuth();
  const [busy, setBusy] = useState(false);
  if (status === 'loading') return <Splash />;
  if (status === 'authed') return <Navigate to={from} replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = { email: validateEmail(email), password: validatePassword(password) };
    setErr(next); setProblem(null); setUnverified(false); setResent(false);
    if (next.email || next.password) return;
    setBusy(true);
    try { await login(email.trim(), password); nav(from, { replace: true }); }
    catch (x) { setProblem(formError(x)); setUnverified(x instanceof ApiError && x.code === 'EMAIL_NOT_VERIFIED'); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout title="Log in">
      <form onSubmit={submit} noValidate>
        <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={err.email} />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={err.password} />
        {problem && <p className="field-error" role="alert">{problem}</p>}
        {unverified && (resent
          ? <p role="status">A new verification link has been sent if the address needs one.</p>
          : <p><button type="button" className="link" onClick={() => { setResent(true); void resendVerification(email.trim()).catch(() => setResent(false)); }}>Send the verification email again</button></p>)}
        <Button type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</Button>
      </form>
      <p><Link to="/register">Create an account</Link> · <Link to="/forgot-password">Forgot password?</Link></p>
    </AuthLayout>
  );
}

export function Register() {
  const { status, register, resendVerification } = useAuth();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [f, setF] = useState({ email: '', username: '', password: '' });
  const [err, setErr] = useState<Record<string, FieldError>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (status === 'loading') return <Splash />;
  if (status === 'authed') return <Navigate to="/" replace />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = { email: validateEmail(f.email), username: validateUsername(f.username), password: validateNewPassword(f.password) };
    setErr(next); setProblem(null);
    if (next.email || next.username || next.password) return;
    setBusy(true);
    try { await register(f.email.trim(), f.username.trim(), f.password); setSentTo(f.email.trim()); }
    catch (x) {
      if (x instanceof ApiError && x.code === 'EMAIL_TAKEN') setErr({ ...next, email: x.message });
      else if (x instanceof ApiError && x.code === 'USERNAME_TAKEN') setErr({ ...next, username: x.message });
      else if (x instanceof ApiError && x.fields.length) setErr({ ...next, email: x.fieldMessage('email'), username: x.fieldMessage('username'), password: x.fieldMessage('password') });
      else setProblem(formError(x));
    } finally { setBusy(false); }
  };
  if (sentTo) return (
    <AuthLayout title="Check your email">
      <p role="status">We sent a verification link to <strong>{sentTo}</strong>. Open it to activate your account, then log in.</p>
      {resent
        ? <p role="status">Sent again, if the address still needs verifying.</p>
        : <p><button type="button" className="link" onClick={() => { setResent(true); void resendVerification(sentTo).catch(() => setResent(false)); }}>Send the email again</button></p>}
      <p><Link to="/login">Go to log in</Link></p>
    </AuthLayout>
  );
  return (
    <AuthLayout title="Create your account">
      <form onSubmit={submit} noValidate>
        <TextField label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={err.email} />
        <TextField label="Username" autoComplete="username" value={f.username} onChange={set('username')} error={err.username} />
        <TextField label="Password" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} error={err.password} />
        <p className="muted small">At least 8 characters, with a letter and a number.</p>
        {problem && <p className="field-error" role="alert">{problem}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Register'}</Button>
      </form>
      <p>Already have an account? <Link to="/login">Log in</Link></p>
    </AuthLayout>
  );
}

export function ForgotPassword() {
  const { forgotPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<FieldError>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = validateEmail(email);
    setError(v); setProblem(null);
    if (v) return;
    setBusy(true);
    try { await forgotPassword(email.trim()); setSent(true); }
    catch (x) { setProblem(formError(x)); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout title="Reset your password">
      {sent ? (
        <p role="status">If an account exists for that email, we have sent reset instructions.</p>
      ) : (
        <form onSubmit={submit} noValidate>
          <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
          {problem && <p className="field-error" role="alert">{problem}</p>}
          <Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</Button>
        </form>
      )}
      <p><Link to="/login">Back to log in</Link></p>
    </AuthLayout>
  );
}

/** Opened from the link in the reset email: /reset-password?token=... */
export function ResetPassword() {
  const { resetPassword } = useAuth();
  const token = useSearchParams()[0].get('token') ?? '';
  const [password, setPassword] = useState('');
  const [error, setError] = useState<FieldError>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = validateNewPassword(password);
    setError(v); setProblem(null);
    if (v) return;
    setBusy(true);
    try { await resetPassword(token, password); setDone(true); }
    catch (x) { setProblem(x instanceof ApiError && x.fields.length ? x.fields[0].message : formError(x)); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout title="Choose a new password">
      {!token ? <p role="alert">This reset link is incomplete. <Link to="/forgot-password">Request a new one</Link>.</p>
        : done ? <p role="status">Your password has been changed. <Link to="/login">Log in</Link></p> : (
          <form onSubmit={submit} noValidate>
            <TextField label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} />
            <p className="muted small">At least 8 characters, with a letter and a number.</p>
            {problem && <p className="field-error" role="alert">{problem} <Link to="/forgot-password">Request a new link</Link></p>}
            <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</Button>
          </form>
        )}
    </AuthLayout>
  );
}

/** One request per token for the life of the page. The provider tree remounts when the signed-in user changes, and the link works only once. */
const verifications = new Map<string, Promise<void>>();

/** Opened from the link in the verification email: /verify-email?token=... */
export function VerifyEmail() {
  const { verifyEmail } = useAuth();
  const token = useSearchParams()[0].get('token') ?? '';
  const [state, setState] = useState<'working' | 'ok' | 'failed'>(token ? 'working' : 'failed');
  useEffect(() => {
    if (!token) return;
    let live = true;
    let p = verifications.get(token);
    if (!p) { p = verifyEmail(token); verifications.set(token, p); }
    p.then(() => { if (live) setState('ok'); }, () => { if (live) setState('failed'); });
    return () => { live = false; };
  }, [token, verifyEmail]);
  return (
    <AuthLayout title="Verify your email">
      {state === 'working' && <p role="status">Checking your link…</p>}
      {state === 'ok' && <p role="status">Your email is verified. <Link to="/login">Log in</Link></p>}
      {state === 'failed' && <p role="alert">This link is invalid or has expired.</p>}
    </AuthLayout>
  );
}
