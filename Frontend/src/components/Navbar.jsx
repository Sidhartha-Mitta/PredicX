import { NavLink, useNavigate } from 'react-router-dom';
import { BrainCircuit, LogOut } from 'lucide-react';

const navItems = [
  { to: '/', label: 'Dashboard' },
  { to: '/datasets', label: 'Datasets' },
  { to: '/preprocess', label: 'Preprocess' },
  { to: '/train', label: 'Train' },
  { to: '/experiments', label: 'Experiments' },
  { to: '/predict', label: 'Predict' },
];

function Navbar({ session, setSession }) {
  const navigate = useNavigate();

  const handleLogout = () => {
    localStorage.removeItem('predicx_jwt');
    localStorage.removeItem('predicx_session_v2');
    if (setSession) {
      setSession({
        uploadData: null,
        targetColumn: '',
        problemType: '',
        trainResult: null,
        stats: { totalTrainingRuns: 0, lastModel: '' },
      });
    }
    navigate('/login');
  };

  const filteredNavItems = navItems.filter((item) => {
    if (item.label === 'Train' && !session?.pipeline_id) {
      return false;
    }
    return true;
  });

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-slate-950/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 text-white">
          <div className="rounded-xl bg-cyan-400/15 p-2 text-cyan-300 ring-1 ring-cyan-300/30">
            <BrainCircuit className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm uppercase tracking-[0.28em] text-cyan-300">PredicX</p>
            <p className="text-lg font-semibold">AutoML Studio</p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-2">
          {filteredNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm transition-all ${
                  isActive
                    ? 'bg-cyan-400/20 text-cyan-200 ring-1 ring-cyan-400/40'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-all cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </nav>
      </div>
    </header>
  );
}

export default Navbar;
