import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Card } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { BuildingSummary } from '../lib/types';
import { useApi } from '../lib/useApi';

export function SetupPage() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  if (me?.flat) return <Navigate to="/" replace />;

  const done = async () => {
    await refresh();
    navigate('/', { replace: true });
  };

  return (
    <div className="page narrow">
      <h1>Welcome, {me?.user.name.split(' ')[0]}</h1>
      <p className="muted">
        Join your flat with the invite code from a flatmate, or create your flat if you are the
        first one here. You can be in one flat at a time.
      </p>
      <JoinFlat onDone={done} />
      <CreateFlat onDone={done} />
    </div>
  );
}

function JoinFlat({ onDone }: { onDone: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') ?? '');
    setBusy(true);
    setError(null);
    try {
      await api.post('/flat/join', { code });
      await onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Card title="Join your flat">
      <form className="form-row" onSubmit={submit}>
        <label className="grow">
          <span className="label">Invite code</span>
          <input
            name="code"
            placeholder="ABCD-2345"
            required
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={12}
            className="code-input"
          />
        </label>
        <button className="btn btn-primary" disabled={busy}>
          Join
        </button>
      </form>
      {error && (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      )}
    </Card>
  );
}

function CreateFlat({ onDone }: { onDone: () => Promise<void> }) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<BuildingSummary | null>(null);
  const [addNew, setAddNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const search = useApi<{ buildings: BuildingSummary[] }>(
    query.trim().length >= 2 && !picked && !addNew
      ? `/buildings?q=${encodeURIComponent(query.trim())}`
      : null,
  );

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = picked
      ? { name: f.get('flatName'), buildingId: picked.id }
      : {
          name: f.get('flatName'),
          building: { name: f.get('bName'), address: f.get('bAddress'), area: f.get('bArea') },
        };
    setBusy(true);
    setError(null);
    try {
      await api.post('/flats', body);
      await onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Card title="Create a new flat">
      <form className="stack" onSubmit={submit}>
        <fieldset className="stack">
          <legend className="label">Building</legend>
          {picked ? (
            <div className="picked">
              <div>
                <strong>{picked.name}</strong>
                <div className="muted small">
                  {picked.address}, {picked.area}
                </div>
              </div>
              <button type="button" className="btn btn-small" onClick={() => setPicked(null)}>
                Change
              </button>
            </div>
          ) : addNew ? (
            <>
              <input
                name="bName"
                placeholder="Building name, e.g. Rose Villa"
                required
                minLength={2}
                maxLength={80}
                aria-label="Building name"
              />
              <input
                name="bAddress"
                placeholder="House / road / block"
                required
                minLength={3}
                maxLength={200}
                aria-label="Building address"
              />
              <input
                name="bArea"
                placeholder="Area, e.g. Dhanmondi"
                required
                minLength={2}
                maxLength={60}
                aria-label="Area"
              />
              <button type="button" className="link-btn" onClick={() => setAddNew(false)}>
                Search existing buildings instead
              </button>
            </>
          ) : (
            <>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search building name or area"
                aria-label="Search buildings"
              />
              {search.data && query.trim().length >= 2 && (
                <ul className="choice-list">
                  {search.data.buildings.map((b) => (
                    <li key={b.id}>
                      <button type="button" onClick={() => setPicked(b)}>
                        <strong>{b.name}</strong>
                        <span className="muted small">
                          {b.address}, {b.area} · {b.flatCount} flat{b.flatCount === 1 ? '' : 's'}
                        </span>
                      </button>
                    </li>
                  ))}
                  {search.data.buildings.length === 0 && (
                    <li className="muted small">No buildings found.</li>
                  )}
                </ul>
              )}
              <button type="button" className="link-btn" onClick={() => setAddNew(true)}>
                + My building is not listed
              </button>
            </>
          )}
        </fieldset>

        {(picked || addNew) && (
          <>
            <label>
              <span className="label">Flat name or number</span>
              <input name="flatName" placeholder="e.g. Flat 4B" required maxLength={40} />
            </label>
            <button className="btn btn-primary" disabled={busy}>
              Create flat
            </button>
          </>
        )}
        {error && (
          <p className="alert alert-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Card>
  );
}
