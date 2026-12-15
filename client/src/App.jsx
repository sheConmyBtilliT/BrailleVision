import { BrowserRouter, Routes, Route, Navigate, NavLink } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth.jsx';
import Login from './pages/Login.jsx';
import Units from './pages/Units.jsx';
import Unit from './pages/Unit.jsx';
import Character from './pages/Character.jsx';
import Progress from './pages/Progress.jsx';
import Assignments from './pages/Assignments.jsx';
import Assignment from './pages/Assignment.jsx';
import Drills from './pages/Drills.jsx';
import TeacherDashboard from './pages/TeacherDashboard.jsx';
import CaregiverDashboard from './pages/CaregiverDashboard.jsx';
import ReviewQueue from './pages/ReviewQueue.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Messages from './pages/Messages.jsx';
import Settings from './pages/Settings.jsx';

function Shell({ children }) {
  const { user, logout } = useAuth();
  return (
    <>
      <a className="skip-link" href="#main">Skip to main content</a>
      <header className="app-bar">
        <div className="layout">
          <h1>BrailleVision</h1>
          {user && (
            <nav aria-label="Main">
              {/* Each role gets only the screens it can use. A teacher has no
                  units to study and a learner has no class to oversee. */}
              {user.role === 'learner' && <>
                <NavLink className="btn btn-secondary btn-small" to="/units">Units</NavLink>
                <NavLink className="btn btn-secondary btn-small" to="/assignments">Assignments</NavLink>
                <NavLink className="btn btn-secondary btn-small" to="/drills">Drills</NavLink>
                <NavLink className="btn btn-secondary btn-small" to="/progress">Progress</NavLink>
              </>}
              {user.role === 'teacher' && <>
                <NavLink className="btn btn-secondary btn-small" to="/class">Class</NavLink>
                <NavLink className="btn btn-secondary btn-small" to="/review">Review</NavLink>
                <NavLink className="btn btn-secondary btn-small" to="/messages">Messages</NavLink>
              </>}
              {user.role === 'caregiver' &&
                <NavLink className="btn btn-secondary btn-small" to="/learners">My learners</NavLink>}
              <NavLink className="btn btn-secondary btn-small" to="/settings">Accessibility</NavLink>
              <button className="btn btn-secondary btn-small" onClick={logout}>
                Sign out<span className="visually-hidden">, {user.name}</span>
              </button>
            </nav>
          )}
        </div>
      </header>
      {children}
    </>
  );
}

function RequireAuth({ children, role }) {
  const { user, loading } = useAuth();
  if (loading) return <main className="layout" id="main"><p>Loading…</p></main>;
  if (!user) return <Navigate to="/login" replace />;
  /* The server enforces this too; this only avoids showing a learner a page
     that would fail for them. */
  if (role && user.role !== role) return <Navigate to={homeFor(user)} replace />;
  return children;
}

/** Where each role lands after signing in. */
function homeFor(user) {
  if (user?.role === 'teacher') return '/class';
  if (user?.role === 'caregiver') return '/learners';
  return '/units';
}

/** Sends whoever lands on an unknown path to their own home. */
function Home() {
  const { user } = useAuth();
  return <Navigate to={homeFor(user)} replace />;
}

function Routed() {
  const { user, loading } = useAuth();
  return (
    <Shell>
      <Routes>
        <Route
          path="/login"
          element={loading ? <p className="layout">Loading…</p>
            : user ? <Navigate to={homeFor(user)} replace /> : <Login />}
        />
        {/* Reachable while signed out: someone who cannot sign in is exactly
            who needs these. */}
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route path="/units" element={<RequireAuth><Units /></RequireAuth>} />
        <Route path="/units/:unitCode" element={<RequireAuth><Unit /></RequireAuth>} />
        <Route path="/characters/:letter" element={<RequireAuth><Character /></RequireAuth>} />
        <Route path="/assignments" element={<RequireAuth><Assignments /></RequireAuth>} />
        <Route path="/assignments/:id" element={<RequireAuth><Assignment /></RequireAuth>} />
        <Route path="/drills" element={<RequireAuth><Drills /></RequireAuth>} />
        <Route path="/progress" element={<RequireAuth><Progress /></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
        <Route path="/class" element={<RequireAuth role="teacher"><TeacherDashboard /></RequireAuth>} />
        <Route path="/review" element={<RequireAuth role="teacher"><ReviewQueue /></RequireAuth>} />
        <Route path="/messages" element={<RequireAuth role="teacher"><Messages /></RequireAuth>} />
        <Route path="/learners" element={<RequireAuth role="caregiver"><CaregiverDashboard /></RequireAuth>} />
        <Route path="*" element={<RequireAuth><Home /></RequireAuth>} />
      </Routes>
    </Shell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routed />
      </AuthProvider>
    </BrowserRouter>
  );
}
