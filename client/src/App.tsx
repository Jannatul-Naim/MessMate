import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { Layout } from './components/Layout';
import { Loading } from './components/ui';
import { AuthProvider, useAuth } from './lib/auth';
import { HomePage } from './pages/Home';
import { NotFoundPage } from './pages/NotFound';

// Pages other than Home are split into their own small chunks and loaded on demand.
const LoginPage = lazy(() => import('./pages/Login').then((m) => ({ default: m.LoginPage })));
const SetupPage = lazy(() => import('./pages/Setup').then((m) => ({ default: m.SetupPage })));
const MealsPage = lazy(() => import('./pages/Meals').then((m) => ({ default: m.MealsPage })));
const BazarPage = lazy(() => import('./pages/Bazar').then((m) => ({ default: m.BazarPage })));
const FlatPage = lazy(() => import('./pages/Flat').then((m) => ({ default: m.FlatPage })));
const BuildingPage = lazy(() =>
  import('./pages/Building').then((m) => ({ default: m.BuildingPage })),
);
const ToLetPage = lazy(() => import('./pages/ToLet').then((m) => ({ default: m.ToLetPage })));
const ListingFormPage = lazy(() =>
  import('./pages/ListingForm').then((m) => ({ default: m.ListingFormPage })),
);
const ProfilePage = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ProfilePage })));

function RequireAuth() {
  const { me, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!me) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

function RequireFlat() {
  const { me } = useAuth();
  if (!me?.flat) return <Navigate to="/setup" replace />;
  return <Outlet />;
}

export function AppRoutes() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<Layout />}>
            <Route element={<RequireFlat />}>
              <Route index element={<HomePage />} />
              <Route path="meals" element={<MealsPage />} />
              <Route path="bazar" element={<BazarPage />} />
              <Route path="flat" element={<FlatPage />} />
            </Route>
            <Route path="setup" element={<SetupPage />} />
            <Route path="buildings/:id" element={<BuildingPage />} />
            <Route path="tolet" element={<ToLetPage />} />
            <Route path="tolet/new" element={<ListingFormPage />} />
            <Route path="tolet/:id/edit" element={<ListingFormPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
