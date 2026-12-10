import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/AuthContext';
import { Button, Card, TextField } from '../components/ui';
import { validateEmail, validatePassword, validateUsername, type FieldError } from '../features/auth/validation';

function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="auth">
      <h1>Study Haven</h1>
      <Card title={title}>{children}</Card>
      <p className="muted">Preview build: sign-in is not connected to the backend yet.</p>
    </main>
  );
}

export function Login() {
  const { session, login } = useAuth();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<{ email: FieldError; password: FieldError }>({ email: null, password: null });
  if (session) return <Navigate to="/" replace />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = { email: validateEmail(email), password: validatePassword(password) };
    setErr(next);
    if (!next.email && !next.password) { login(email.trim()); nav(from, { replace: true }); }
  };
  return (
    <AuthLayout title="Log in">
      <form onSubmit={submit} noValidate>
        <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={err.email} />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={err.password} />
        <Button type="submit">Log in</Button>
      </form>
      <p><Link to="/register">Create an account</Link> · <Link to="/forgot-password">Forgot password?</Link></p>
    </AuthLayout>
  );
}

export function Register() {
  const { session, login } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ email: '', username: '', password: '' });
  const [err, setErr] = useState<Record<string, FieldError>>({});
  if (session) return <Navigate to="/" replace />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = { email: validateEmail(f.email), username: validateUsername(f.username), password: validatePassword(f.password) };
    setErr(next);
    if (!next.email && !next.username && !next.password) { login(f.email.trim()); nav('/', { replace: true }); }
  };
  return (
    <AuthLayout title="Create your account">
      <form onSubmit={submit} noValidate>
        <TextField label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={err.email} />
        <TextField label="Username" autoComplete="username" value={f.username} onChange={set('username')} error={err.username} />
        <TextField label="Password" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} error={err.password} />
        <Button type="submit">Register</Button>
      </form>
      <p>Already have an account? <Link to="/login">Log in</Link></p>
    </AuthLayout>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<FieldError>(null);
  const [sent, setSent] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = validateEmail(email);
    setError(v);
    if (!v) setSent(true);
  };
  return (
    <AuthLayout title="Reset your password">
      {sent ? (
        <p role="status">If an account exists for that email, reset instructions will be sent.</p>
      ) : (
        <form onSubmit={submit} noValidate>
          <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
          <Button type="submit">Send reset link</Button>
        </form>
      )}
      <p><Link to="/login">Back to log in</Link></p>
    </AuthLayout>
  );
}
