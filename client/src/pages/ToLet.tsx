import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { ActionButton, Empty, ErrorBox, Loading, Segmented } from '../components/ui';
import { api } from '../lib/api';
import { dateLabel, firstName } from '../lib/format';
import { GENDER_LABEL, rentLabel, TYPE_LABEL } from '../lib/listing';
import type { Listing } from '../lib/types';
import { useApi } from '../lib/useApi';

type View = 'offer' | 'wanted' | 'mine';

export function ToLetPage() {
  const [params, setParams] = useSearchParams();
  const view = (
    ['offer', 'wanted', 'mine'].includes(params.get('view') ?? '') ? params.get('view') : 'offer'
  ) as View;
  const type = params.get('type') ?? '';
  const area = params.get('area') ?? '';
  const maxRent = params.get('maxRent') ?? '';
  const [page, setPage] = useState(1);

  const set = (key: string, value: string) => {
    setPage(1);
    setParams(
      (p) => {
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );
  };

  const query = new URLSearchParams({ kind: view, page: String(page) });
  if (type) query.set('type', type);
  if (area.trim()) query.set('area', area.trim());
  if (/^\d+$/.test(maxRent)) query.set('maxRent', maxRent);
  const res = useApi<{ listings: Listing[]; hasMore?: boolean }>(
    view === 'mine' ? '/listings/mine' : `/listings?${query.toString()}`,
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>To-Let</h1>
          <p className="muted">Seats, rooms and flats for bachelors.</p>
        </div>
        <Link to="/tolet/new" className="btn btn-primary">
          <Icon name="plus" size={16} /> Post
        </Link>
      </div>

      <Segmented
        label="Listings"
        value={view}
        onChange={(v) => set('view', v === 'offer' ? '' : v)}
        options={[
          { value: 'offer', label: 'Available' },
          { value: 'wanted', label: 'Wanted' },
          { value: 'mine', label: 'My posts' },
        ]}
      />

      {view !== 'mine' && (
        <div className="filters">
          <label>
            <span className="label">Type</span>
            <select value={type} onChange={(e) => set('type', e.target.value)}>
              <option value="">Any</option>
              <option value="seat">Seat</option>
              <option value="room">Room</option>
              <option value="flat">Whole flat</option>
            </select>
          </label>
          <label>
            <span className="label">Area</span>
            <input
              type="search"
              value={area}
              placeholder="e.g. Mirpur"
              maxLength={60}
              onChange={(e) => set('area', e.target.value)}
            />
          </label>
          <label>
            <span className="label">Max rent (৳)</span>
            <input
              inputMode="numeric"
              value={maxRent}
              placeholder="Any"
              onChange={(e) => set('maxRent', e.target.value.replace(/\D/g, '').slice(0, 8))}
            />
          </label>
        </div>
      )}

      {res.error && <ErrorBox message={res.error} onRetry={res.reload} />}
      {!res.data && !res.error && <Loading />}
      {res.data && (
        <>
          {res.data.listings.length === 0 ? (
            <Empty>
              {view === 'mine'
                ? "You haven't posted anything yet."
                : 'Nothing matches right now. Try other filters.'}
            </Empty>
          ) : (
            <ul className="listing-grid">
              {res.data.listings.map((l) => (
                <ListingCard key={l.id} l={l} onChange={res.reload} />
              ))}
            </ul>
          )}
          {view !== 'mine' && (page > 1 || res.data.hasMore) && (
            <div className="pager">
              <button
                type="button"
                className="btn"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn"
                disabled={!res.data.hasMore}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ListingCard({ l, onChange }: { l: Listing; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const tel = l.contactPhone.replace(/[^+\d]/g, '');
  return (
    <li className={`listing ${l.status === 'closed' ? 'closed' : ''}`}>
      <div className="listing-top">
        <span className={`badge ${l.kind === 'wanted' ? 'badge-alt' : ''}`}>
          {l.kind === 'wanted' ? 'Wanted' : TYPE_LABEL[l.type]}
        </span>
        {l.status === 'closed' && <span className="badge">Closed</span>}
        <span className="rent">
          {rentLabel(l.rent)}
          <small>/mo</small>
        </span>
      </div>
      <h3>{l.title}</h3>
      <p className="muted small">
        {l.area}
        {l.address ? ` · ${l.address}` : ''}
        {l.buildingName ? ` · ${l.buildingName}` : ''}
      </p>
      <p className="small">
        {l.kind === 'wanted'
          ? `Looking for: ${TYPE_LABEL[l.type]}`
          : `For: ${GENDER_LABEL[l.gender]}`}{' '}
        · from {dateLabel(l.availableFrom)}
      </p>
      {open && l.description && <p className="listing-desc">{l.description}</p>}
      <div className="listing-foot">
        <span className="person small">
          <Avatar name={l.owner.name} src={l.owner.avatarUrl} size={24} />
          {l.isMine ? 'You' : firstName(l.owner.name)}
        </span>
        {l.description && (
          <button
            type="button"
            className="link-btn small"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? 'Less' : 'Details'}
          </button>
        )}
        {!l.isMine && (
          <a className="btn btn-small btn-primary" href={`tel:${tel}`}>
            <Icon name="phone" size={14} /> Call
          </a>
        )}
      </div>
      {l.isMine && (
        <div className="listing-owner">
          <Link className="btn btn-small" to={`/tolet/${l.id}/edit`}>
            Edit
          </Link>
          <ActionButton
            className="btn btn-small"
            action={() =>
              api.patch(`/listings/${l.id}/status`, {
                status: l.status === 'active' ? 'closed' : 'active',
              })
            }
            onDone={onChange}
          >
            {l.status === 'active' ? 'Mark as taken' : 'Reopen'}
          </ActionButton>
          <ActionButton
            className="btn btn-small btn-ghost danger"
            confirm="Delete this post?"
            action={() => api.delete(`/listings/${l.id}`)}
            onDone={onChange}
          >
            Delete
          </ActionButton>
        </div>
      )}
    </li>
  );
}
