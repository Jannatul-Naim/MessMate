import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Card, ErrorBox, Loading } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useMe } from '../lib/auth';
import type { Listing } from '../lib/types';
import { useApi } from '../lib/useApi';

export function ListingFormPage() {
  const { id } = useParams();
  const editing = useApi<{ listing: Listing }>(id ? `/listings/${encodeURIComponent(id)}` : null);
  if (id && !editing.data) {
    return editing.error ? <ErrorBox message={editing.error} /> : <Loading />;
  }
  return <ListingForm existing={editing.data?.listing} />;
}

function ListingForm({ existing }: { existing?: Listing }) {
  const { user, flat } = useMe();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const rent = Number(f.get('rent'));
    if (!Number.isInteger(rent) || rent < 0) {
      setError('Rent must be a whole number');
      return;
    }
    const body = {
      kind: f.get('kind'),
      type: f.get('type'),
      title: f.get('title'),
      area: f.get('area'),
      address: f.get('address') ?? '',
      rent,
      availableFrom: f.get('availableFrom'),
      gender: f.get('gender'),
      description: f.get('description') ?? '',
      contactPhone: f.get('contactPhone'),
      buildingId:
        f.get('inBuilding') === 'on' && flat ? flat.building.id : (existing?.buildingId ?? null),
    };
    setBusy(true);
    setError(null);
    try {
      if (existing) await api.put(`/listings/${existing.id}`, body);
      else await api.post('/listings', body);
      navigate('/tolet?view=mine');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="page narrow">
      <h1>{existing ? 'Edit post' : 'New To-Let post'}</h1>
      <Card>
        <form className="stack" onSubmit={submit}>
          <fieldset className="radio-row">
            <legend className="label">I am…</legend>
            <label className="check">
              <input
                type="radio"
                name="kind"
                value="offer"
                defaultChecked={(existing?.kind ?? 'offer') === 'offer'}
              />
              <span>Offering a place</span>
            </label>
            <label className="check">
              <input
                type="radio"
                name="kind"
                value="wanted"
                defaultChecked={existing?.kind === 'wanted'}
              />
              <span>Looking for a place</span>
            </label>
          </fieldset>
          <div className="grid-form">
            <label>
              <span className="label">Type</span>
              <select name="type" defaultValue={existing?.type ?? 'seat'}>
                <option value="seat">Seat (in a shared room)</option>
                <option value="room">Room</option>
                <option value="flat">Whole flat</option>
              </select>
            </label>
            <label>
              <span className="label">For</span>
              <select name="gender" defaultValue={existing?.gender ?? 'male'}>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="any">Anyone</option>
              </select>
            </label>
          </div>
          <label>
            <span className="label">Title</span>
            <input
              name="title"
              required
              minLength={4}
              maxLength={100}
              defaultValue={existing?.title}
              placeholder="e.g. Seat available near Farmgate"
            />
          </label>
          <div className="grid-form">
            <label>
              <span className="label">Area</span>
              <input
                name="area"
                required
                minLength={2}
                maxLength={60}
                defaultValue={existing?.area ?? flat?.building.area}
              />
            </label>
            <label>
              <span className="label">Rent per month (৳)</span>
              <input
                name="rent"
                required
                inputMode="numeric"
                pattern="\d{1,8}"
                defaultValue={existing?.rent}
              />
            </label>
            <label>
              <span className="label">Available from</span>
              <input
                name="availableFrom"
                type="date"
                required
                defaultValue={existing?.availableFrom ?? today}
              />
            </label>
            <label>
              <span className="label">Contact phone</span>
              <input
                name="contactPhone"
                type="tel"
                required
                maxLength={20}
                defaultValue={existing?.contactPhone ?? user.phone ?? ''}
              />
            </label>
          </div>
          <label>
            <span className="label">Address (optional)</span>
            <input name="address" maxLength={200} defaultValue={existing?.address} />
          </label>
          {flat && !existing && (
            <label className="check">
              <input type="checkbox" name="inBuilding" />
              <span>It's in my building ({flat.building.name})</span>
            </label>
          )}
          <label>
            <span className="label">Details (optional)</span>
            <textarea
              name="description"
              rows={4}
              maxLength={1500}
              defaultValue={existing?.description}
              placeholder="Meal system, Wi-Fi, nearby bus stop, rules…"
            />
          </label>
          {error && (
            <p className="alert alert-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={() => navigate(-1)}>
              Cancel
            </button>
            <button className="btn btn-primary" disabled={busy}>
              {existing ? 'Save changes' : 'Publish'}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
