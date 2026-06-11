import { useEffect, useState } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import { getDashboardStats } from '../services/api';
import ModelCard from '../components/ModelCard';
import { 
  Database, 
  Layers, 
  Cpu, 
  Award, 
  Calendar, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  Loader2, 
  PlusCircle, 
  TrendingUp 
} from 'lucide-react';

function Dashboard() {
  const { notify } = useOutletContext();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    total_datasets: 0,
    total_experiments: 0,
    total_models: 0,
    recent_runs: [],
    best_model: null
  });

  useEffect(() => {
    let active = true;
    const fetchStats = async () => {
      try {
        const stats = await getDashboardStats();
        if (active) {
          setData(stats);
        }
      } catch (err) {
        console.error(err);
        if (active) {
          notify('Failed to load dashboard statistics', 'error');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchStats();
    return () => {
      active = false;
    };
  }, [notify]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-cyan-400" />
        <p className="text-sm text-slate-400">Loading your AutoML workspace...</p>
      </div>
    );
  }

  const { total_datasets, total_experiments, total_models, recent_runs, best_model } = data;

  return (
    <section className="space-y-8 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white tracking-tight">Workspace Dashboard</h1>
          <p className="mt-2 text-slate-400">Manage and monitor your isolated AutoML resources and metrics.</p>
        </div>
        <Link
          to="/upload"
          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 px-4 py-2.5 text-sm font-semibold text-white transition-all hover:scale-[1.02] hover:shadow-[0_0_20px_rgba(34,211,238,0.25)]"
        >
          <PlusCircle className="h-4 w-4" />
          Ingest Dataset
        </Link>
      </div>

      {/* Main Stats Grid */}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900/40 p-6 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold uppercase tracking-wider text-slate-400">Total Datasets</p>
            <div className="rounded-xl bg-cyan-400/10 p-2.5 text-cyan-300 ring-1 ring-cyan-400/20">
              <Database className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-4 text-4xl font-bold text-white">{total_datasets}</p>
          <p className="mt-2 text-xs text-slate-500">Datasets uploaded and indexed</p>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900/40 p-6 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold uppercase tracking-wider text-slate-400">Total Experiments</p>
            <div className="rounded-xl bg-indigo-400/10 p-2.5 text-indigo-300 ring-1 ring-indigo-400/20">
              <Layers className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-4 text-4xl font-bold text-white">{total_experiments}</p>
          <p className="mt-2 text-xs text-slate-500">AutoML experiments created</p>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900/40 p-6 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold uppercase tracking-wider text-slate-400">Models Trained</p>
            <div className="rounded-xl bg-emerald-400/10 p-2.5 text-emerald-300 ring-1 ring-emerald-400/20">
              <Cpu className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-4 text-4xl font-bold text-white">{total_models}</p>
          <p className="mt-2 text-xs text-slate-500">Unique ML candidates trained</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recent Runs */}
        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-slate-900/30 p-6 backdrop-blur-xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-white">Recent Runs</h2>
            <span className="text-xs text-slate-500">Showing last 5 executions</span>
          </div>

          {recent_runs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <AlertCircle className="h-10 w-10 text-slate-600 mb-2" />
              <p className="text-sm text-slate-400">No model runs recorded yet</p>
              <Link to="/upload" className="mt-2 text-xs text-cyan-400 hover:underline">
                Get started by uploading data
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm text-slate-300">
                <thead>
                  <tr className="border-b border-white/10 text-xs font-semibold uppercase text-slate-400">
                    <th className="pb-3 pr-4">Model</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4">Primary Metrics</th>
                    <th className="pb-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {recent_runs.map((run) => (
                    <tr key={run.id} className="group hover:bg-white/5 transition-all">
                      <td className="py-3.5 pr-4 font-medium text-white">{run.model_name}</td>
                      <td className="py-3.5 pr-4">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
                          run.status === 'success' || run.status === 'complete' || run.status === 'RUNNING'
                            ? 'bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-300 ring-1 ring-rose-500/20'
                        }`}>
                          {run.status === 'success' || run.status === 'complete' || run.status === 'RUNNING' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <XCircle className="h-3 w-3" />
                          )}
                          {run.status}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4">
                        <div className="flex flex-wrap gap-2">
                          {run.metrics && Object.entries(run.metrics).slice(0, 3).map(([key, val]) => (
                            <span key={key} className="rounded bg-white/5 px-2 py-0.5 text-xs text-slate-400 font-mono">
                              {key}: {typeof val === 'number' ? val.toFixed(4) : val}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 text-slate-500 text-xs">
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {new Date(run.created_at).toLocaleDateString()}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Best Performing Model */}
        <div className="rounded-2xl border border-white/10 bg-slate-900/30 p-6 backdrop-blur-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-white">Best Performing Model</h2>
              <Award className="h-5 w-5 text-yellow-400" />
            </div>

            {!best_model ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <TrendingUp className="h-10 w-10 text-slate-600 mb-2" />
                <p className="text-sm text-slate-400">No models marked as best yet</p>
                <p className="mt-1.5 text-xs text-slate-500">Train models from the Train page to rank models</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl bg-white/5 p-4 border border-white/5">
                  <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Model Name</p>
                  <p className="mt-1 text-lg font-semibold text-white">{best_model.model_name}</p>
                </div>

                <div className="rounded-xl bg-white/5 p-4 border border-white/5">
                  <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Saved Location</p>
                  <p className="mt-1 text-xs text-slate-400 font-mono truncate">{best_model.model_path}</p>
                </div>

                {best_model.metrics && (
                  <div className="rounded-xl bg-white/5 p-4 border border-white/5">
                    <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Performance Metrics</p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {Object.entries(best_model.metrics).slice(0, 4).map(([key, val]) => (
                        <div key={key} className="rounded bg-slate-950/40 p-2">
                          <p className="text-[10px] uppercase text-slate-500">{key}</p>
                          <p className="text-sm font-semibold text-cyan-300 font-mono">
                            {typeof val === 'number' ? val.toFixed(4) : val}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {best_model && (
            <div className="mt-6">
              <Link
                to="/predict"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/15 py-3 text-sm font-semibold text-white transition-all cursor-pointer border border-white/5"
              >
                Use Model for Predictions
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default Dashboard;
