import { useEffect, useMemo, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import Dashboard from './pages/Dashboard';
import Datasets from './pages/Datasets';
import Preprocess from './pages/Preprocess';
import Train from './pages/Train';
import Experiments from './pages/Experiments';
import Predict from './pages/Predict';
import Login from './pages/Login';
import Register from './pages/Register';
import ProtectedRoute from './components/ProtectedRoute';

const SESSION_KEY = 'predicx_session_v2';

function Toasts({ toasts }) {
  return (
    <div className="fixed right-4 top-20 z-[70] space-y-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`rounded-lg px-4 py-3 text-sm shadow-lg backdrop-blur ${
            toast.type === 'error'
              ? 'border border-rose-300/30 bg-rose-500/20 text-rose-100'
              : 'border border-emerald-300/30 bg-emerald-500/20 text-emerald-100'
          }`}
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}

function AuthLayout({ notify }) {
  const contextValue = useMemo(() => ({ notify }), [notify]);
  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_right,#164e63_0%,#020617_45%,#000000_100%)] text-white">
      <div className="pointer-events-none fixed inset-0 bg-[linear-gradient(120deg,rgba(34,211,238,0.06),transparent_35%,rgba(56,189,248,0.08))]" />
      <main className="relative z-10 mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Outlet context={contextValue} />
      </main>
    </div>
  );
}

function AppLayout({ session, setSession, notify }) {
  const outletValue = useMemo(() => ({ session, setSession, notify }), [session, setSession, notify]);

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_right,#164e63_0%,#020617_45%,#000000_100%)] text-white">
      <div className="pointer-events-none fixed inset-0 bg-[linear-gradient(120deg,rgba(34,211,238,0.06),transparent_35%,rgba(56,189,248,0.08))]" />
      <Navbar session={session} setSession={setSession} />
      <main className="relative z-10 mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Outlet context={outletValue} />
      </main>
    </div>
  );
}

function App() {
  const [session, setSession] = useState(() => {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) {
      return {
        uploadData: null,
        targetColumn: '',
        problemType: '',
        trainResult: null,
        stats: { totalTrainingRuns: 0, lastModel: '' },
      };
    }

    try {
      return JSON.parse(raw);
    } catch {
      return {
        uploadData: null,
        targetColumn: '',
        problemType: '',
        trainResult: null,
        stats: { totalTrainingRuns: 0, lastModel: '' },
      };
    }
  });

  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }, [session]);

  const notify = (message, type = 'success') => {
    const id = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : Math.random().toString(36).substring(2, 11) + Date.now().toString(36);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3000);
  };

  return (
    <BrowserRouter>
      <Toasts toasts={toasts} />
      <Routes>
        {/* Auth public routes */}
        <Route element={<AuthLayout notify={notify} />}>
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
        </Route>

        {/* Protected app routes */}
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<AppLayout session={session} setSession={setSession} notify={notify} />}>
            <Route index element={<Dashboard />} />
            <Route path="datasets" element={<Datasets />} />
            <Route path="preprocess" element={<Preprocess />} />
            <Route path="train" element={<Train />} />
            <Route path="experiments" element={<Experiments />} />
            <Route path="predict" element={<Predict />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
