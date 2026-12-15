import { useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../components/Avatar';
import { MonthPicker, useMonth } from '../components/MonthPicker';
import { ActionButton, Card, Empty, ErrorBox, Loading, Stat, Stepper } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useMe } from '../lib/auth';
import { addDays, addMonths, dateLabel, dayLabel, firstName, meals, money } from '../lib/format';
import { useMonthData } from '../lib/month';
import type { Notice } from '../lib/types';
import { useApi } from '../lib/useApi';

export function HomePage() {
  const { user, flat } = useMe();
  const myFlat = flat!;
  const [month, setMonth] = useMonth(myFlat.currentMonth);
  const m = useMonthData(month);
  const notices = useApi<{ notices: Notice[] }>('/flat/notices');
  const [mealError, setMealError] = useState<string | null>(null);

  const d = m.data;
  const me = d?.ledger.members.find((x) => x.userId === user.id);
  const cur = d?.currency ?? myFlat.currency;
  const isCurrent = month === myFlat.currentMonth;
  const today = d?.today ?? myFlat.today;
  const tomorrow = addDays(today, 1);
  const nextDuty = d?.market.find((x) => x.date >= today && x.userId === user.id);
  const todayDuty = d?.market.find((x) => x.date === today);

  async function changeMeal(date: string, count: number) {
    setMealError(null);
    try {
      await m.setMeals([{ userId: user.id, date, count }]);
    } catch (e) {
      setMealError(errorMessage(e));
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Hi, {firstName(user.name)}</h1>
          <p className="muted">
            {myFlat.name} · {myFlat.building.name}
          </p>
        </div>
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
          <div className="banner">
            <span>
              Meal manager this month:{' '}
              <strong>{d.managerId === user.id ? 'You' : m.nameOf(d.managerId)}</strong>
            </span>
            {d.closed && <span className="badge">Closed</span>}
          </div>

          {isCurrent && !d.closed && (
            <Card title="Your meals">
              <div className="today-meals">
                {[today, tomorrow]
                  .filter((date) => date.startsWith(month))
                  .map((date) => (
                    <div key={date} className="today-row">
                      <div>
                        <strong>{date === today ? 'Today' : 'Tomorrow'}</strong>
                        <div className="muted small">{dayLabel(date)}</div>
                      </div>
                      <Stepper
                        label={`meals on ${dayLabel(date)}`}
                        value={m.mealOf(user.id, date)}
                        onChange={(v) => changeMeal(date, v)}
                      />
                    </div>
                  ))}
              </div>
              {mealError && <p className="inline-error">{mealError}</p>}
              <Link className="link-more" to="/meals">
                Plan more days →
              </Link>
            </Card>
          )}

          <div className="stats">
            <Stat label="My meals" value={meals(me?.meals ?? 0)} />
            <Stat label="Meal rate" value={money(Math.round(d.ledger.mealRate), cur)} />
            <Stat label="My cost" value={money(me?.totalCost ?? 0, cur)} />
            <Stat
              label={(me?.balance ?? 0) < 0 ? 'I owe' : 'I get back'}
              value={money(Math.abs(me?.balance ?? 0), cur)}
              tone={(me?.balance ?? 0) < 0 ? 'bad' : 'good'}
            />
          </div>

          {isCurrent && (
            <Card title="Bazar duty">
              <p>
                Today:{' '}
                <strong>
                  {todayDuty
                    ? todayDuty.userId === user.id
                      ? 'You'
                      : m.nameOf(todayDuty.userId)
                    : 'Nobody assigned'}
                </strong>
              </p>
              <p className="muted">
                {nextDuty
                  ? `Your next bazar day: ${dayLabel(nextDuty.date)}`
                  : 'You have no bazar days left this month.'}
              </p>
            </Card>
          )}

          <Card
            title="Month summary"
            action={
              d.canManage && !d.closed && month <= myFlat.currentMonth ? (
                <ActionButton
                  className="btn btn-small"
                  confirm="Close this month? Nobody can change its meals or costs after that (the admin can reopen it)."
                  action={() => api.post(`/flat/months/${month}/close`)}
                  onDone={m.reload}
                >
                  Close month
                </ActionButton>
              ) : d.closed && d.isAdmin ? (
                <ActionButton
                  className="btn btn-small"
                  action={() => api.post(`/flat/months/${month}/reopen`)}
                  onDone={m.reload}
                >
                  Reopen
                </ActionButton>
              ) : null
            }
          >
            <div className="summary-grid">
              <Stat label="Total meals" value={meals(d.ledger.totalMeals)} />
              <Stat label="Bazar cost" value={money(d.ledger.marketCost, cur)} />
              <Stat label="Shared costs" value={money(d.ledger.sharedCost, cur)} />
              <Stat label="Cash with manager" value={money(d.ledger.cashInHand, cur)} />
            </div>
            {d.ledger.members.length === 0 ? (
              <Empty>No one here this month.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Member</th>
                      <th scope="col" className="num">
                        Meals
                      </th>
                      <th scope="col" className="num">
                        Cost
                      </th>
                      <th scope="col" className="num hide-sm">
                        Paid
                      </th>
                      <th scope="col" className="num">
                        Balance
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.ledger.members.map((x) => {
                      const p = d.participants.find((pp) => pp.userId === x.userId);
                      return (
                        <tr key={x.userId} className={x.userId === user.id ? 'me-row' : ''}>
                          <td>
                            <span className="person">
                              <Avatar name={x.name} src={p?.avatarUrl} size={26} />
                              {firstName(x.name)}
                            </span>
                          </td>
                          <td className="num">{meals(x.meals)}</td>
                          <td className="num">{money(x.totalCost, cur)}</td>
                          <td className="num hide-sm">
                            {money(x.deposits + x.paidOutOfPocket, cur)}
                          </td>
                          <td className={`num ${x.balance < 0 ? 'tone-bad' : 'tone-good'}`}>
                            {money(x.balance, cur)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="muted small">
              Balance = paid − cost. Negative means the member still owes the mess.
            </p>
          </Card>

          <Card
            title="Notices"
            action={
              <Link to="/flat#notices" className="link-more">
                All →
              </Link>
            }
          >
            {notices.data?.notices.length ? (
              <ul className="notice-list">
                {notices.data.notices.slice(0, 3).map((n) => (
                  <li key={n.id}>
                    <p>{n.body}</p>
                    <span className="muted small">
                      {firstName(n.author)} · {dateLabel(n.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No notices yet.</Empty>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
