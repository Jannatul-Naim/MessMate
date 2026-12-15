import { useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { MonthPicker, useMonth } from '../components/MonthPicker';
import { ActionButton, Card, Empty, ErrorBox, Loading, Segmented, Stat } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useMe } from '../lib/auth';
import { addMonths, dayLabel, firstName, money, monthDates, parseMoney } from '../lib/format';
import { useMonthData } from '../lib/month';

type Tab = 'schedule' | 'costs' | 'deposits';
type MonthCtx = ReturnType<typeof useMonthData>;

export function BazarPage() {
  const { flat } = useMe();
  const myFlat = flat!;
  const [month, setMonth] = useMonth(myFlat.currentMonth);
  const [tab, setTab] = useState<Tab>('schedule');
  const m = useMonthData(month);
  const d = m.data;
  const cur = d?.currency ?? myFlat.currency;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Bazar &amp; money</h1>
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
          <div className="stats">
            <Stat label="Bazar cost" value={money(d.ledger.marketCost, cur)} />
            <Stat label="Meal rate" value={money(Math.round(d.ledger.mealRate), cur)} />
            <Stat label="Deposits" value={money(d.ledger.totalDeposits, cur)} />
            <Stat label="Cash with manager" value={money(d.ledger.cashInHand, cur)} />
          </div>
          {d.closed && (
            <p className="alert">
              <Icon name="lock" size={16} /> This month is closed.
            </p>
          )}
          <Segmented
            label="Section"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'schedule', label: 'Schedule' },
              { value: 'costs', label: 'Costs' },
              { value: 'deposits', label: 'Deposits' },
            ]}
          />
          {tab === 'schedule' && <Schedule month={month} m={m} />}
          {tab === 'costs' && <Costs month={month} m={m} />}
          {tab === 'deposits' && <Deposits month={month} m={m} />}
        </>
      )}
    </div>
  );
}

function useFormAction(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, form?: HTMLFormElement) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      form?.reset();
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function Schedule({ month, m }: { month: string; m: MonthCtx }) {
  const { user } = useMe();
  const d = m.data!;
  const [showAll, setShowAll] = useState(false);
  const dates = monthDates(month);
  const duty = new Map(d.market.map((x) => [x.date, x.userId]));
  const editable = d.canManage && !d.closed;
  const visible = editable
    ? dates.filter((date) => showAll || date >= d.today || duty.has(date))
    : d.market.map((x) => x.date).filter((date) => showAll || date >= d.today);
  const auto = useFormAction(m.reload);
  const active = d.participants.filter((p) => p.active);

  return (
    <>
      {editable && (
        <Card title="Fill the schedule automatically">
          <p className="muted small">Members take turns in the flat's rotation order.</p>
          <form
            className="grid-form"
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void auto.run(() =>
                api.post(`/flat/months/${month}/market/auto`, {
                  everyDays: Number(f.get('every')),
                  fromDate: String(f.get('from')),
                }),
              );
            }}
          >
            <label>
              <span className="label">Bazar every</span>
              <select name="every" defaultValue="2">
                {[1, 2, 3, 4, 5, 7].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? 'day' : `${n} days`}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Starting</span>
              <input
                type="date"
                name="from"
                required
                min={dates[0]}
                max={dates[dates.length - 1]}
                defaultValue={d.today.startsWith(month) ? d.today : dates[0]}
              />
            </label>
            <button className="btn btn-primary" disabled={auto.busy}>
              Fill
            </button>
          </form>
          {auto.error && <p className="inline-error">{auto.error}</p>}
        </Card>
      )}

      <Card
        title="Bazar days"
        action={
          <button type="button" className="link-btn" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Upcoming only' : 'Show past days'}
          </button>
        }
      >
        {visible.length === 0 ? (
          <Empty>
            {d.canManage ? 'No days to show.' : 'The meal manager has not set bazar days yet.'}
          </Empty>
        ) : (
          <ul className="duty-list">
            {visible.map((date) => {
              const uid = duty.get(date);
              return (
                <li key={date} className={uid === user.id ? 'me-row' : ''}>
                  <span className={date === d.today ? 'strong' : ''}>
                    {date === d.today ? 'Today · ' : ''}
                    {dayLabel(date)}
                  </span>
                  {editable ? (
                    <select
                      aria-label={`Bazar on ${dayLabel(date)}`}
                      value={uid ?? ''}
                      onChange={async (e) => {
                        await api
                          .put(`/flat/months/${month}/market`, {
                            date,
                            userId: e.target.value ? Number(e.target.value) : null,
                          })
                          .catch((err: unknown) => auto.setError(errorMessage(err)));
                        m.reload();
                      }}
                    >
                      <option value="">—</option>
                      {active.map((p) => (
                        <option key={p.userId} value={p.userId}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <strong>
                      {uid === user.id ? 'You' : uid ? firstName(m.nameOf(uid)) : '—'}
                    </strong>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

function Costs({ month, m }: { month: string; m: MonthCtx }) {
  const { user } = useMe();
  const d = m.data!;
  const cur = d.currency;
  const form = useFormAction(m.reload);
  const dates = monthDates(month);
  const defaultDate = d.today.startsWith(month) ? d.today : dates[0];

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    const f = new FormData(el);
    const amount = parseMoney(String(f.get('amount')));
    if (amount === null) {
      form.setError('Enter a valid amount, e.g. 450 or 99.50');
      return;
    }
    const paid = String(f.get('paidBy') ?? user.id);
    void form.run(
      () =>
        api.post(`/flat/months/${month}/expenses`, {
          date: String(f.get('date')),
          category: String(f.get('category')),
          description: String(f.get('description')),
          amount,
          paidBy: paid === 'fund' ? null : Number(paid),
        }),
      el,
    );
  }

  return (
    <>
      {!d.closed && (
        <Card title="Add a cost">
          <form className="grid-form" onSubmit={submit}>
            <label className="span-2">
              <span className="label">What did you buy?</span>
              <input
                name="description"
                required
                maxLength={160}
                placeholder="Rice, fish, vegetables…"
              />
            </label>
            <label>
              <span className="label">Amount ({cur})</span>
              <input
                name="amount"
                required
                inputMode="decimal"
                placeholder="0"
                autoComplete="off"
              />
            </label>
            <label>
              <span className="label">Date</span>
              <input
                type="date"
                name="date"
                required
                min={dates[0]}
                max={dates[dates.length - 1]}
                defaultValue={defaultDate}
              />
            </label>
            <label>
              <span className="label">Type</span>
              <select name="category" defaultValue="market">
                <option value="market">Bazar (meal cost)</option>
                <option value="shared">Shared bill (split equally)</option>
              </select>
            </label>
            {d.canManage ? (
              <label>
                <span className="label">Paid by</span>
                <select name="paidBy" defaultValue="fund">
                  <option value="fund">Mess fund (manager's cash)</option>
                  {d.participants.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.name} (own pocket)
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="muted small span-2">
                You paid this from your own pocket — it counts toward what you've paid.
              </p>
            )}
            <button className="btn btn-primary" disabled={form.busy}>
              Add cost
            </button>
          </form>
          {form.error && (
            <p className="inline-error" role="alert">
              {form.error}
            </p>
          )}
        </Card>
      )}

      <Card title="Costs this month">
        {d.expenses.length === 0 ? (
          <Empty>No costs recorded yet.</Empty>
        ) : (
          <ul className="entry-list">
            {d.expenses.map((x) => (
              <li key={x.id}>
                <div className="entry-main">
                  <strong>{x.description}</strong>
                  <span className="muted small">
                    {dayLabel(x.date)} · {x.category === 'market' ? 'Bazar' : 'Shared bill'} · paid
                    by {x.paidBy === user.id ? 'you' : m.nameOf(x.paidBy)}
                  </span>
                </div>
                <span className="amount">{money(x.amount, cur)}</span>
                {!d.closed && (d.canManage || x.createdBy === user.id) && (
                  <ActionButton
                    className="icon-btn"
                    confirm={`Delete "${x.description}"?`}
                    action={() => api.delete(`/flat/expenses/${x.id}`)}
                    onDone={m.reload}
                  >
                    <Icon name="trash" size={18} />
                    <span className="sr-only">Delete {x.description}</span>
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function Deposits({ month, m }: { month: string; m: MonthCtx }) {
  const { user } = useMe();
  const d = m.data!;
  const cur = d.currency;
  const form = useFormAction(m.reload);
  const dates = monthDates(month);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    const f = new FormData(el);
    const amount = parseMoney(String(f.get('amount')));
    if (amount === null) {
      form.setError('Enter a valid amount, e.g. 2000');
      return;
    }
    void form.run(
      () =>
        api.post(`/flat/months/${month}/deposits`, {
          userId: Number(f.get('userId')),
          amount,
          date: String(f.get('date')),
          note: String(f.get('note') ?? ''),
        }),
      el,
    );
  }

  return (
    <>
      {d.canManage && !d.closed ? (
        <Card title="Record a deposit">
          <form className="grid-form" onSubmit={submit}>
            <label>
              <span className="label">From</span>
              <select name="userId" required>
                {d.participants.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Amount ({cur})</span>
              <input
                name="amount"
                required
                inputMode="decimal"
                placeholder="0"
                autoComplete="off"
              />
            </label>
            <label>
              <span className="label">Date</span>
              <input
                type="date"
                name="date"
                required
                min={dates[0]}
                max={dates[dates.length - 1]}
                defaultValue={d.today.startsWith(month) ? d.today : dates[0]}
              />
            </label>
            <label>
              <span className="label">Note (optional)</span>
              <input name="note" maxLength={120} placeholder="bKash, cash…" />
            </label>
            <button className="btn btn-primary" disabled={form.busy}>
              Save deposit
            </button>
          </form>
          {form.error && (
            <p className="inline-error" role="alert">
              {form.error}
            </p>
          )}
        </Card>
      ) : (
        !d.closed && (
          <p className="muted small">
            Give your deposit to the meal manager — they record it here.
          </p>
        )
      )}

      <Card title="Deposits this month">
        {d.deposits.length === 0 ? (
          <Empty>No deposits yet.</Empty>
        ) : (
          <ul className="entry-list">
            {d.deposits.map((x) => (
              <li key={x.id}>
                <div className="entry-main">
                  <strong>{x.userId === user.id ? 'You' : m.nameOf(x.userId)}</strong>
                  <span className="muted small">
                    {dayLabel(x.date)}
                    {x.note ? ` · ${x.note}` : ''}
                  </span>
                </div>
                <span className="amount">{money(x.amount, cur)}</span>
                {d.canManage && !d.closed && (
                  <ActionButton
                    className="icon-btn"
                    confirm="Delete this deposit?"
                    action={() => api.delete(`/flat/deposits/${x.id}`)}
                    onDone={m.reload}
                  >
                    <Icon name="trash" size={18} />
                    <span className="sr-only">Delete deposit</span>
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
