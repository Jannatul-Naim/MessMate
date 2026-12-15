import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { ActionButton, Card, Empty, ErrorBox, Loading } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth, useMe } from '../lib/auth';
import { dateLabel, firstName, monthLabel } from '../lib/format';
import type { FlatDetail, Member, Notice } from '../lib/types';
import { useApi } from '../lib/useApi';

export function FlatPage() {
  const res = useApi<FlatDetail>('/flat');
  const d = res.data;
  if (!d) return res.error ? <ErrorBox message={res.error} onRetry={res.reload} /> : <Loading />;
  const isAdmin = d.role === 'admin';

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{d.flat.name}</h1>
          <p className="muted">
            <Link to={`/buildings/${d.building.id}`}>{d.building.name}</Link> · {d.building.address}
            , {d.building.area}
          </p>
        </div>
      </div>
      <Invite code={d.flat.inviteCode} isAdmin={isAdmin} onChange={res.reload} />
      <Members d={d} onChange={res.reload} />
      <Rotation d={d} onChange={res.reload} />
      <Notices isAdmin={isAdmin} />
      {isAdmin && <Settings d={d} onChange={res.reload} />}
      <Leave isAdmin={isAdmin} memberCount={d.members.length} />
    </div>
  );
}

function Invite({
  code,
  isAdmin,
  onChange,
}: {
  code: string;
  isAdmin: boolean;
  onChange: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const text = `Join our flat on MessMate with invite code ${code}`;
    try {
      if (navigator.share)
        await navigator.share({ title: 'MessMate invite', text, url: window.location.origin });
      else {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* user cancelled sharing */
    }
  };
  return (
    <Card title="Invite flatmates">
      <p className="muted small">Share this code. Flatmates sign in and enter it to join.</p>
      <div className="invite">
        <code className="invite-code">{code}</code>
        <button type="button" className="btn" onClick={share}>
          <Icon name="copy" size={16} /> {copied ? 'Copied!' : 'Share'}
        </button>
        {isAdmin && (
          <ActionButton
            className="btn btn-ghost"
            confirm="Create a new code? The old code will stop working."
            action={() => api.post('/flat/invite/regenerate')}
            onDone={onChange}
          >
            New code
          </ActionButton>
        )}
      </div>
    </Card>
  );
}

function Members({ d, onChange }: { d: FlatDetail; onChange: () => void }) {
  const { user } = useMe();
  const isAdmin = d.role === 'admin';
  return (
    <Card title={`Flatmates (${d.members.length})`}>
      <ul className="member-list">
        {d.members.map((m) => (
          <li key={m.userId}>
            <Avatar name={m.name} src={m.avatarUrl} size={40} />
            <div className="grow">
              <strong>
                {m.name}
                {m.userId === user.id && ' (you)'}
              </strong>
              <div className="muted small">
                {m.role === 'admin' ? 'Admin · ' : ''}since {dateLabel(m.joinedAt)}
              </div>
            </div>
            {m.phone && m.userId !== user.id && (
              <a
                className="icon-btn"
                href={`tel:${m.phone.replace(/[^+\d]/g, '')}`}
                aria-label={`Call ${m.name}`}
              >
                <Icon name="phone" size={18} />
              </a>
            )}
            {isAdmin && m.userId !== user.id && <MemberMenu member={m} onChange={onChange} />}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function MemberMenu({ member, onChange }: { member: Member; onChange: () => void }) {
  const { refresh } = useAuth();
  return (
    <details className="menu">
      <summary className="btn btn-small btn-ghost" aria-label={`Options for ${member.name}`}>
        •••
      </summary>
      <div className="menu-pop">
        <ActionButton
          className="menu-item"
          confirm={`Make ${member.name} the flat admin? You will become a normal member.`}
          action={() => api.post('/flat/admin', { userId: member.userId })}
          onDone={() => {
            onChange();
            void refresh();
          }}
        >
          Make admin
        </ActionButton>
        <ActionButton
          className="menu-item danger"
          confirm={`Remove ${member.name} from the flat? Their past meals and payments are kept.`}
          action={() => api.delete(`/flat/members/${member.userId}`)}
          onDone={onChange}
        >
          Remove from flat
        </ActionButton>
      </div>
    </details>
  );
}

function Rotation({ d, onChange }: { d: FlatDetail; onChange: () => void }) {
  const isAdmin = d.role === 'admin';
  const [error, setError] = useState<string | null>(null);
  const name = (id: number | null) => d.members.find((m) => m.userId === id)?.name ?? '—';

  async function move(index: number, delta: number) {
    const ids = d.members.map((m) => m.userId);
    const j = index + delta;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    setError(null);
    try {
      await api.put('/flat/rotation', { userIds: ids });
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function assign(month: string, userId: number) {
    setError(null);
    try {
      await api.put(`/flat/managers/${month}`, { userId });
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Card title="Meal manager rotation">
      <p className="muted small">
        One flatmate manages meals and bazar money each month, taking turns in this order.
      </p>
      <ul className="schedule">
        {d.managers.map((s) => (
          <li key={s.month} className={s.month === d.currentMonth ? 'me-row' : ''}>
            <span>
              {monthLabel(s.month)}
              {s.month === d.currentMonth && <span className="badge">Now</span>}
            </span>
            {isAdmin && s.month >= d.currentMonth ? (
              <select
                aria-label={`Manager for ${monthLabel(s.month)}`}
                value={s.userId ?? ''}
                onChange={(e) => assign(s.month, Number(e.target.value))}
              >
                {d.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            ) : (
              <strong>{firstName(name(s.userId))}</strong>
            )}
          </li>
        ))}
      </ul>
      {isAdmin && d.members.length > 1 && (
        <>
          <h3 className="subhead">Turn order</h3>
          <ol className="order-list">
            {d.members.map((m, i) => (
              <li key={m.userId}>
                <span className="grow">{m.name}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${m.name} up`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <Icon name="up" size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${m.name} down`}
                  disabled={i === d.members.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <Icon name="down" size={18} />
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
    </Card>
  );
}

function Notices({ isAdmin }: { isAdmin: boolean }) {
  const { user } = useMe();
  const res = useApi<{ notices: Notice[] }>('/flat/notices');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body = String(new FormData(form).get('body') ?? '');
    setBusy(true);
    setError(null);
    try {
      await api.post('/flat/notices', { body });
      form.reset();
      res.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Notice board" id="notices">
      <form className="form-row" onSubmit={submit}>
        <label className="grow">
          <span className="sr-only">New notice</span>
          <input name="body" required maxLength={500} placeholder="e.g. Gas bill due on Friday" />
        </label>
        <button className="btn btn-primary" disabled={busy}>
          Post
        </button>
      </form>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {res.data?.notices.length ? (
        <ul className="notice-list">
          {res.data.notices.map((n) => (
            <li key={n.id}>
              <p>{n.body}</p>
              <span className="muted small">
                {n.author} · {dateLabel(n.createdAt)}
              </span>
              {(n.userId === user.id || isAdmin) && (
                <ActionButton
                  className="link-btn danger small"
                  confirm="Delete this notice?"
                  action={() => api.delete(`/flat/notices/${n.id}`)}
                  onDone={res.reload}
                >
                  Delete
                </ActionButton>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !res.loading && <Empty>No notices yet.</Empty>
      )}
    </Card>
  );
}

function Settings({ d, onChange }: { d: FlatDetail; onChange: () => void }) {
  const { refresh } = useAuth();
  const [status, setStatus] = useState<{ ok?: boolean; error?: string }>({});
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await api.patch('/flat', { name: f.get('name'), currency: f.get('currency') });
      setStatus({ ok: true });
      onChange();
      void refresh();
    } catch (err) {
      setStatus({ error: errorMessage(err) });
    }
  }
  return (
    <Card title="Flat settings">
      <form className="grid-form" onSubmit={submit}>
        <label>
          <span className="label">Flat name</span>
          <input name="name" defaultValue={d.flat.name} required maxLength={40} />
        </label>
        <label>
          <span className="label">Currency symbol</span>
          <input name="currency" defaultValue={d.flat.currency} required maxLength={5} />
        </label>
        <button className="btn">Save</button>
      </form>
      {status.ok && <p className="ok-text">Saved.</p>}
      {status.error && <p className="inline-error">{status.error}</p>}
    </Card>
  );
}

function Leave({ isAdmin, memberCount }: { isAdmin: boolean; memberCount: number }) {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const warning =
    isAdmin && memberCount > 1
      ? 'Leave this flat? Admin will pass to the longest-staying flatmate. Your past meals and payments stay in the records.'
      : 'Leave this flat? Your past meals and payments stay in the records.';
  return (
    <div className="danger-zone">
      <ActionButton
        className="btn btn-danger"
        confirm={warning}
        action={() => api.post('/flat/leave')}
        onDone={async () => {
          await refresh();
          navigate('/setup', { replace: true });
        }}
      >
        Leave flat
      </ActionButton>
    </div>
  );
}
