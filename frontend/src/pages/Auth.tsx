import { useState, type FormEvent, type ReactNode } from 'react';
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

/** Shown once, right after registering. The code is the only way to get back in without email. */
function RecoveryCodeScreen({ code, saved, setSaved, busy, problem, onContinue }: { code: string; saved: boolean; setSaved: (v: boolean) => void; busy: boolean; problem: string | null; onContinue: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <AuthLayout title="Save your recovery code">
      <p>If you forget your password, this code is the only way back into your account. It is shown only once.</p>
      <p className="recovery-code" aria-label="Your recovery code">{code}</p>
      <p>
        <button type="button" className="link" onClick={() => { void navigator.clipboard?.writeText(code).then(() => setCopied(true)).catch(() => undefined); }}>{copied ? 'Copied' : 'Copy the code'}</button>
      </p>
      <p className="muted small">Write it down or keep it in a safe place. Anyone who has it can reset your password.</p>
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I have saved my recovery code</label>
      {problem && <p className="field-error" role="alert">{problem}</p>}
      <Button type="button" disabled={!saved || busy} onClick={onContinue}>{busy ? 'Logging in…' : 'Continue to the game'}</Button>
    </AuthLayout>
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
  const [busy, setBusy] = useState(false);
  if (status === 'loading') return <Splash />;
  if (status === 'authed') return <Navigate to={from} replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = { email: validateEmail(email), password: validatePassword(password) };
    setErr(next); setProblem(null);
    if (next.email || next.password) return;
    setBusy(true);
    try { await login(email.trim(), password); nav(from, { replace: true }); }
    catch (x) { setProblem(formError(x)); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout title="Log in">
      <form onSubmit={submit} noValidate>
        <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={err.email} />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={err.password} />
        {problem && <p className="field-error" role="alert">{problem}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</Button>
      </form>
      <p><Link to="/register">Create an account</Link> · <Link to="/recover">Forgot password?</Link></p>
    </AuthLayout>
  );
}

export function Register() {
  const { status, register, login } = useAuth();
  const nav = useNavigate();
  const [code, setCode] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [f, setF] = useState({ email: '', username: '', password: '' });
  const [err, setErr] = useState<Record<string, FieldError>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (code) return <RecoveryCodeScreen code={code} saved={saved} setSaved={setSaved} busy={busy} problem={problem} onContinue={async () => { setBusy(true); setProblem(null); try { await login(f.email.trim(), f.password); nav('/', { replace: true }); } catch (x) { setProblem(formError(x)); setBusy(false); } }} />;
  if (status === 'loading') return <Splash />;
  if (status === 'authed') return <Navigate to="/" replace />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = { email: validateEmail(f.email), username: validateUsername(f.username), password: validateNewPassword(f.password) };
    setErr(next); setProblem(null);
    if (next.email || next.username || next.password) return;
    setBusy(true);
    try { setCode(await register(f.email.trim(), f.username.trim(), f.password)); }
    catch (x) {
      if (x instanceof ApiError && x.code === 'EMAIL_TAKEN') setErr({ ...next, email: x.message });
      else if (x instanceof ApiError && x.code === 'USERNAME_TAKEN') setErr({ ...next, username: x.message });
      else if (x instanceof ApiError && x.fields.length) setErr({ ...next, email: x.fieldMessage('email'), username: x.fieldMessage('username'), password: x.fieldMessage('password') });
      else setProblem(formError(x));
    } finally { setBusy(false); }
  };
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

/** Password reset with no email: username + recovery code. */
export function Recover() {
  const { recoverPassword } = useAuth();
  const [f, setF] = useState({ username: '', code: '', password: '' });
  const [err, setErr] = useState<Record<string, FieldError>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = { username: validateUsername(f.username), code: f.code.trim() ? null : 'Enter your recovery code.', password: validateNewPassword(f.password) };
    setErr(next); setProblem(null);
    if (next.username || next.code || next.password) return;
    setBusy(true);
    try { setFresh(await recoverPassword(f.username.trim(), f.code.trim(), f.password)); }
    catch (x) { setProblem(x instanceof ApiError && x.fields.length ? x.fields[0].message : formError(x)); }
    finally { setBusy(false); }
  };
  if (fresh) return (
    <AuthLayout title="Password changed">
      <p role="status">Your password has been changed. Your old code no longer works, so here is your new recovery code. Save it now.</p>
      <p className="recovery-code" aria-label="Your new recovery code">{fresh}</p>
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I have saved my new recovery code</label>
      <p>{saved ? <Link to="/login">Log in</Link> : <span className="muted small">Tick the box to continue.</span>}</p>
    </AuthLayout>
  );
  return (
    <AuthLayout title="Reset your password">
      <form onSubmit={submit} noValidate>
        <TextField label="Username" autoComplete="username" value={f.username} onChange={set('username')} error={err.username} />
        <TextField label="Recovery code" autoComplete="off" value={f.code} onChange={set('code')} error={err.code} />
        <TextField label="New password" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} error={err.password} />
        <p className="muted small">At least 8 characters, with a letter and a number.</p>
        {problem && <p className="field-error" role="alert">{problem}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'Checking…' : 'Change password'}</Button>
      </form>
      <p className="muted small">No recovery code? Accounts made before codes existed can make one on the Profile page while logged in.</p>
      <p><Link to="/login">Back to log in</Link> · <Link to="/forgot-password">Reset by email instead</Link></p>
    </AuthLayout>
  );
}
