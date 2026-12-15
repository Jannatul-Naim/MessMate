import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Avatar } from '../components/Avatar';
import { Card } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth, useMe } from '../lib/auth';

export function ProfilePage() {
  const { user, flat } = useMe();
  const { refresh, logout } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState<{ ok?: boolean; error?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setStatus({});
    try {
      await api.patch('/me', {
        name: f.get('name'),
        phone: String(f.get('phone') ?? '').trim(),
        sharePhone: f.get('sharePhone') === 'on',
      });
      await refresh();
      setStatus({ ok: true });
    } catch (err) {
      setStatus({ error: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page narrow">
      <div className="profile-head">
        <Avatar name={user.name} src={user.avatarUrl} size={64} />
        <div>
          <h1>{user.name}</h1>
          <p className="muted">{user.email}</p>
          {flat && (
            <p className="muted small">
              {flat.name} · {flat.building.name}
            </p>
          )}
        </div>
      </div>
      <Card title="Your details">
        <form className="stack" onSubmit={submit}>
          <label>
            <span className="label">Display name</span>
            <input name="name" defaultValue={user.name} required maxLength={60} />
          </label>
          <label>
            <span className="label">Phone (optional)</span>
            <input
              name="phone"
              type="tel"
              defaultValue={user.phone ?? ''}
              placeholder="01XXXXXXXXX"
              maxLength={20}
            />
            <span className="hint">Your flatmates can see it so they can reach you.</span>
          </label>
          <label className="check">
            <input type="checkbox" name="sharePhone" defaultChecked={user.sharePhone} />
            <span>Also show my phone to people in my building</span>
          </label>
          <button className="btn btn-primary" disabled={busy}>
            Save
          </button>
          {status.ok && (
            <p className="ok-text" role="status">
              Saved.
            </p>
          )}
          {status.error && (
            <p className="inline-error" role="alert">
              {status.error}
            </p>
          )}
        </form>
      </Card>
      <button
        type="button"
        className="btn btn-ghost full"
        onClick={async () => {
          await logout();
          navigate('/login', { replace: true });
        }}
      >
        Sign out
      </button>
    </div>
  );
}
