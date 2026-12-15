import { useParams } from 'react-router';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Card, ErrorBox, Loading } from '../components/ui';
import type { BuildingDetail } from '../lib/types';
import { useApi } from '../lib/useApi';

export function BuildingPage() {
  const { id } = useParams();
  const res = useApi<BuildingDetail>(`/buildings/${encodeURIComponent(id ?? '')}`);
  const d = res.data;
  if (!d) return res.error ? <ErrorBox message={res.error} onRetry={res.reload} /> : <Loading />;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            <Icon name="building" size={24} /> {d.building.name}
          </h1>
          <p className="muted">
            {d.building.address}, {d.building.area}
          </p>
        </div>
      </div>
      {!d.isResident && (
        <p className="alert">Only people living in this building can see who lives in each flat.</p>
      )}
      <div className="flat-grid">
        {d.flats.map((f) => (
          <Card key={f.id} title={f.isMine ? `${f.name} (yours)` : f.name}>
            {d.isResident ? (
              <ul className="member-list compact">
                {f.members.map((m) => (
                  <li key={m.userId}>
                    <Avatar name={m.name} src={m.avatarUrl} size={30} />
                    <span className="grow">{m.name}</span>
                    {m.phone && (
                      <a
                        className="icon-btn"
                        href={`tel:${m.phone.replace(/[^+\d]/g, '')}`}
                        aria-label={`Call ${m.name}`}
                      >
                        <Icon name="phone" size={16} />
                      </a>
                    )}
                  </li>
                ))}
                {f.members.length === 0 && <li className="muted small">No one lives here yet.</li>}
              </ul>
            ) : (
              <p className="muted small">
                {f.memberCount} member{f.memberCount === 1 ? '' : 's'}
              </p>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
