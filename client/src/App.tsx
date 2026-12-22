import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth, homeFor, nextPath } from './store/auth';
import { AppShell, RequireAuth } from './components/AppShell';
import { Toaster } from './components/Toaster';
import { PageLoader } from './components/ui';
import Landing from './pages/Landing';
import Research from './pages/Research';
import Login from './pages/Login';
import Onboarding from './pages/Onboarding';
import WorkerHome from './pages/worker/Home';
import JobDetail from './pages/worker/JobDetail';
import MyShifts from './pages/worker/MyShifts';
import LiveShift from './pages/worker/LiveShift';
import WorkerWallet from './pages/worker/Wallet';
import WorkerProfile from './pages/worker/Profile';
import Dashboard from './pages/employer/Dashboard';
import PostJob from './pages/employer/PostJob';
import ManageJob from './pages/employer/ManageJob';
import EmployerWallet from './pages/employer/Wallet';
import Chat from './pages/Chat';
import Notifications from './pages/Notifications';
import Admin from './pages/Admin';

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

// Finishing sign-up lands here. A shared shift opens again; otherwise a business goes straight to posting its first one.
function SignUp() {
  const user = useAuth((s) => s.user);
  const [params] = useSearchParams();
  if (!user) return <Navigate to="/login" replace />;
  if (user.onboarded) return <Navigate to={nextPath(params) || (user.role === 'employer' ? '/e/post' : homeFor(user.role))} replace />;
  return <Onboarding />;
}

export default function App() {
  const { ready, init } = useAuth();
  useEffect(() => {
    init();
  }, [init]);
  if (!ready) return <PageLoader />;
  return (
    <>
      <ScrollTop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/research" element={<Research />} />
        <Route path="/login" element={<Login />} />
        <Route path="/onboarding" element={<SignUp />} />

        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route element={<RequireAuth role="worker" />}>
              <Route path="/w" element={<WorkerHome />} />
              <Route path="/w/jobs/:id" element={<JobDetail />} />
              <Route path="/w/shifts" element={<MyShifts />} />
              <Route path="/w/shifts/:id" element={<LiveShift />} />
              <Route path="/w/wallet" element={<WorkerWallet />} />
              <Route path="/w/profile" element={<WorkerProfile />} />
            </Route>
            <Route element={<RequireAuth role="employer" />}>
              <Route path="/e" element={<Dashboard />} />
              <Route path="/e/post" element={<PostJob />} />
              <Route path="/e/jobs/:id" element={<ManageJob />} />
              <Route path="/e/wallet" element={<EmployerWallet />} />
            </Route>
            <Route element={<RequireAuth role="admin" />}>
              <Route path="/admin" element={<Admin />} />
            </Route>
            <Route path="/chat" element={<Chat />} />
            <Route path="/chat/:id" element={<Chat />} />
            <Route path="/notifications" element={<Notifications />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster />
    </>
  );
}
