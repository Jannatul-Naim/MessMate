import { useState, type FormEvent } from 'react';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { MonthPicker, useMonth } from '../components/MonthPicker';
import { Card, ErrorBox, Loading, Stepper } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useMe } from '../lib/auth';
import { addDays, addMonths, dayLabel, firstName, meals, monthDates } from '../lib/format';
import { useMonthData } from '../lib/month';

export function MealsPage() {
  const { user, flat } = useMe();
  const myFlat = flat!;
  const [month, setMonth] = useMonth(myFlat.currentMonth);
  const m = useMonthData(month);
  const d = m.data;
  const dates = monthDates(month);
  const today = d?.today ?? myFlat.today;
  const [picked, setPicked] = useState<string | null>(null);
  const day =
    picked && picked.startsWith(month) ? picked : today.startsWith(month) ? today : dates[0]!;
  const [error, setError] = useState<string | null>(null);

  const canEdit = (userId: number, date: string) =>
    !!d && !d.closed && (d.canManage || (userId === user.id && date >= today));

  async function change(userId: number, date: string, count: number) {
    setError(null);
    try {
      await m.setMeals([{ userId, date, count }]);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const people =
    d?.participants.filter((p) => p.active || d.meals.some((x) => x.userId === p.userId)) ?? [];
  const dayTotal = people.reduce((s, p) => s + m.mealOf(p.userId, day), 0);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Meals</h1>
        <MonthPicker
          month={month}
          onChange={setMonth}
          min={myFlat.createdMonth}
          max={addMonths(myFlat.currentMonth, 1)}
        />
      </div>

      {m.error && !d && <ErrorBox message={m.error} onRetry={m.reload} />}
      {!d && !m.error && <Loading />}

      {d && (
        <>
          {d.closed && (
            <p className="alert">
              <Icon name="lock" size={16} /> This month is closed. Meals can no longer be changed.
            </p>
          )}

          <Card>
            <div className="day-nav">
              <button
                type="button"
                className="icon-btn"
                aria-label="Previous day"
                disabled={day <= dates[0]!}
                onClick={() => setPicked(addDays(day, -1))}
              >
                <Icon name="left" />
              </button>
              <div className="day-title">
                <strong>{day === today ? 'Today' : dayLabel(day)}</strong>
                <span className="muted small">
                  {day === today ? dayLabel(day) : `${meals(dayTotal)} meals`}
                </span>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Next day"
                disabled={day >= dates[dates.length - 1]!}
                onClick={() => setPicked(addDays(day, 1))}
              >
                <Icon name="right" />
              </button>
            </div>
            <ul className="meal-list">
              {people.map((p) => (
                <li key={p.userId} className={p.userId === user.id ? 'me-row' : ''}>
                  <span className="person">
                    <Avatar name={p.name} src={p.avatarUrl} size={32} />
                    <span>
                      {p.userId === user.id ? 'You' : firstName(p.name)}
                      {p.userId === d.managerId && <span className="badge">Manager</span>}
                    </span>
                  </span>
                  <Stepper
                    label={`meals for ${p.name} on ${dayLabel(day)}`}
                    value={m.mealOf(p.userId, day)}
                    disabled={!canEdit(p.userId, day)}
                    onChange={(v) => change(p.userId, day, v)}
                  />
                </li>
              ))}
            </ul>
            {error && (
              <p className="inline-error" role="alert">
                {error}
              </p>
            )}
            {!d.canManage && (
              <p className="muted small">
                You can change your own meals from today onward. Count your guests in your own
                meals. Past days are fixed by the meal manager.
              </p>
            )}
          </Card>

          {!d.closed && <RangeForm month={month} m={m} userId={user.id} today={today} />}

          <Card title="Month totals">
            <ul className="totals">
              {d.ledger.members.map((x) => (
                <li key={x.userId}>
                  <span>{x.userId === user.id ? 'You' : firstName(x.name)}</span>
                  <strong>{meals(x.meals)}</strong>
                </li>
              ))}
              <li className="total">
                <span>Total</span>
                <strong>{meals(d.ledger.totalMeals)}</strong>
              </li>
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}

function RangeForm({
  month,
  m,
  userId,
  today,
}: {
  month: string;
  m: ReturnType<typeof useMonthData>;
  userId: number;
  today: string;
}) {
  const d = m.data!;
  const dates = monthDates(month);
  const minDate = d.canManage ? dates[0]! : today > dates[0]! ? today : dates[0]!;
  const [status, setStatus] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState(false);

  if (minDate > dates[dates.length - 1]!) return null;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const who = Number(f.get('who') ?? userId);
    const from = String(f.get('from'));
    const to = String(f.get('to'));
    const count = Number(f.get('count'));
    if (from > to) {
      setStatus({ error: '"From" must be before "to"' });
      return;
    }
    const entries = dates
      .filter((date) => date >= from && date <= to && date >= minDate)
      .map((date) => ({ userId: who, date, count }));
    setBusy(true);
    setStatus({});
    try {
      await m.setMeals(entries);
      setStatus({ ok: `Saved ${entries.length} day${entries.length === 1 ? '' : 's'}.` });
    } catch (err) {
      setStatus({ error: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Set many days at once">
      <p className="muted small">
        Going home for a few days? Set your meals to 0 for the whole trip.
      </p>
      <form className="grid-form" onSubmit={submit}>
        {d.canManage && (
          <label>
            <span className="label">Member</span>
            <select name="who" defaultValue={userId}>
              {d.participants.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span className="label">From</span>
          <input
            type="date"
            name="from"
            required
            min={minDate}
            max={dates[dates.length - 1]}
            defaultValue={minDate}
          />
        </label>
        <label>
          <span className="label">To</span>
          <input
            type="date"
            name="to"
            required
            min={minDate}
            max={dates[dates.length - 1]}
            defaultValue={dates[dates.length - 1]}
          />
        </label>
        <label>
          <span className="label">Meals per day</span>
          <select name="count" defaultValue="2">
            {[0, 0.5, 1, 1.5, 2, 2.5, 3].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary" disabled={busy}>
          Apply
        </button>
      </form>
      {status.ok && (
        <p className="ok-text" role="status">
          {status.ok}
        </p>
      )}
      {status.error && (
        <p className="inline-error" role="alert">
          {status.error}
        </p>
      )}
    </Card>
  );
}
