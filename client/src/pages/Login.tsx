import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { loadGoogleIdentity } from '../lib/google';
import { useApi } from '../lib/useApi';

interface AuthConfig {
  googleClientId: string | null;
  devLogin: boolean;
}

const FEATURES = [
  ['Daily meals', 'Everyone marks their own meals. No more notebook.'],
  ['Bazar & costs', 'Record market costs and deposits. Meal rate is calculated for you.'],
  ['Monthly manager', 'The meal manager rotates every month, in turn.'],
  ['To-Let', 'Find a seat, a room or a flat — or post one.'],
];

export function LoginPage() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const config = useApi<AuthConfig>('/auth/config');
  const buttonRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const clientId = config.data?.googleClientId;

  useEffect(() => {
    if (!clientId || !buttonRef.current) return;
    const el = buttonRef.current;
    let cancelled = false;
    loadGoogleIdentity()
      .then((gid) => {
        if (cancelled) return;
        gid.initialize({
          client_id: clientId,
          use_fedcm_for_prompt: true,
          callback: async ({ credential }) => {
            setBusy(true);
            setError(null);
            try {
              await api.post('/auth/google', { credential });
              await refresh();
              navigate('/', { replace: true });
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setBusy(false);
            }
          },
        });
        gid.renderButton(el, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: 280,
        });
      })
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [clientId, navigate, refresh]);

  async function devLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/dev', { name: form.get('name'), email: form.get('email') });
      await refresh();
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (me) return <Navigate to={me.flat ? '/' : '/setup'} replace />;

  return (
    <main className="login">
      <div className="login-card">
        <img src="/favicon.svg" alt="" width={56} height={56} />
        <h1>MessMate</h1>
        <p className="lead">Meals, bazar and flat life for bachelors — sorted, fair and simple.</p>

        <div className="login-actions">
          {config.loading && <p className="muted">Loading…</p>}
          {clientId && <div ref={buttonRef} className="google-btn" aria-busy={busy} />}
          {config.data && !clientId && !config.data.devLogin && (
            <p className="alert alert-error">Google sign-in is not configured on this server.</p>
          )}
          {config.data?.devLogin && (
            <form className="dev-login" onSubmit={devLogin}>
              <p className="muted small">Developer sign-in (local only)</p>
              <input
                name="name"
                placeholder="Your name"
                required
                maxLength={60}
                aria-label="Name"
              />
              <input
                name="email"
                type="email"
                placeholder="you@example.com"
                required
                aria-label="Email"
              />
              <button className="btn btn-primary" disabled={busy}>
                Sign in
              </button>
            </form>
          )}
          {error && (
            <p className="alert alert-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <ul className="features">
          {FEATURES.map(([title, body]) => (
            <li key={title}>
              <strong>{title}</strong>
              <span>{body}</span>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
