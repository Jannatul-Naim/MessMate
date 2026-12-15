import { Suspense } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '../lib/auth';
import { Avatar } from './Avatar';
import { Icon, type IconName } from './Icon';
import { Loading } from './ui';

const NAV: { to: string; label: string; icon: IconName; needsFlat: boolean }[] = [
  { to: '/', label: 'Home', icon: 'home', needsFlat: true },
  { to: '/meals', label: 'Meals', icon: 'meal', needsFlat: true },
  { to: '/bazar', label: 'Bazar', icon: 'bag', needsFlat: true },
  { to: '/flat', label: 'Flat', icon: 'users', needsFlat: true },
  { to: '/tolet', label: 'To-Let', icon: 'key', needsFlat: false },
];

export function Layout() {
  const { me } = useAuth();
  const hasFlat = !!me?.flat;
  const items = NAV.filter((n) => hasFlat || !n.needsFlat);
  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="topbar">
        <Link to={hasFlat ? '/' : '/setup'} className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>MessMate</span>
        </Link>
        <nav className="topnav" aria-label="Main">
          {!hasFlat && (
            <NavLink to="/setup" end>
              Join a flat
            </NavLink>
          )}
          {items.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        {me && (
          <Link to="/profile" className="me-link" aria-label="Your profile">
            <Avatar name={me.user.name} src={me.user.avatarUrl} size={34} />
          </Link>
        )}
      </header>
      <main id="main" className="content">
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
      <nav className="bottomnav" aria-label="Main">
        {!hasFlat && (
          <NavLink to="/setup" end>
            <Icon name="home" />
            <span>Start</span>
          </NavLink>
        )}
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}>
            <Icon name={n.icon} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
