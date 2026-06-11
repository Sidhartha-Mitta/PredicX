import { useEffect, useState } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import { 
  listExperiments, 
  listRuns, 
  retrainModel, 
  listDatasets 
} from '../services/api';
import { 
  Layers, 
  Calendar, 
  Loader2, 
  AlertCircle, 
  Settings2, 
  Activity, 
  CheckCircle2, 
  XCircle, 
  Award, 
  RefreshCw 
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  CartesianGrid, 
  XAxis, 
  YAxis, 
  Tooltip, 
  Legend 
} from 'recharts';

function Experiments() {
  const { notify } = useOutletContext();
  const navigate = useNavigate();

  const [experimentsList, setExperimentsList] = useState([]);
  const [selectedExperiment, setSelectedExperiment] = useState(null);
  const [runsList, setRunsList] = useState([]);
  
  // Loading states
  const [loadingExps, setLoadingExps] = useState(true);
  const [loadingRuns, setLoadingRuns] = useState(false);

  // Retrain modal states
  const [showRetrainModal, setShowRetrainModal] = useState(false);
  const [selectedRunToRetrain, setSelectedRunToRetrain] = useState(null);
  const [datasetsOptions, setDatasetsOptions] = useState([]);
  const [newDatasetId, setNewDatasetId] = useState('');
  const [hyperparamsText, setHyperparamsText] = useState('{}');
  const [submittingRetrain, setSubmittingRetrain] = useState(false);

  // Fetch experiments
  const fetchExperiments = async (selectId = null) => {
    try {
      const list = await listExperiments();
      setExperimentsList(list);
      
      if (selectId) {
        handleSelectExperiment(list.find(e => e.id === selectId));
      } else if (list.length > 0 && !selectedExperiment) {
        handleSelectExperiment(list[0]);
      }
    } catch (err) {
      console.error(err);
      notify('Failed to load experiments history', 'error');
    } finally {
      setLoadingExps(false);
    }
  };

  useEffect(() => {
    fetchExperiments();
    loadDatasetsForModal();
  }, []);

  const loadDatasetsForModal = async () => {
    try {
      const list = await listDatasets();
      setDatasetsOptions(list);
    } catch (err) {
      console.error('Failed to load dataset options for modal', err);
    }
  };

  const handleSelectExperiment = async (exp) => {
    setSelectedExperiment(exp);
    setLoadingRuns(true);
    try {
      const runs = await listRuns(exp.id);
      setRunsList(runs);
    } catch (err) {
      console.error(err);
      notify('Failed to load experiment runs', 'error');
    } finally {
      setLoadingRuns(false);
    }
  };

  const handleOpenRetrainModal = (run) => {
    setSelectedRunToRetrain(run);
    setNewDatasetId('');
    
    // Parse parameters
    const hyper = run.params?.hyperparameters || {};
    setHyperparamsText(JSON.stringify(hyper, null, 2));
    setShowRetrainModal(true);
  };

  const handleStartRetrain = async (e) => {
    e.preventDefault();
    if (!selectedRunToRetrain) return;

    let updated_params = {};
    try {
      updated_params = JSON.parse(hyperparamsText);
    } catch (err) {
      notify('Invalid JSON in hyperparameters field', 'error');
      return;
    }

    setSubmittingRetrain(true);
    try {
      const result = await retrainModel(selectedRunToRetrain.id, {
        new_dataset_id: newDatasetId || null,
        updated_params
      });

      notify(
        result.is_promoted_to_best 
          ? 'Retraining complete! Model promoted as new Best.' 
          : 'Retraining complete! New run registered.'
      );
      
      setShowRetrainModal(false);
      
      // Reload runs
      if (selectedExperiment) {
        handleSelectExperiment(selectedExperiment);
      }
    } catch (err) {
      console.error(err);
      notify(err.response?.data?.detail || 'Failed to retrain model', 'error');
    } finally {
      setSubmittingRetrain(false);
    }
  };

  // Chart preparation
  const getChartData = () => {
    if (!runsList.length || !selectedExperiment) return [];
    
    const metricKey = ['classification', 'binary_classification'].includes(selectedExperiment.problem_type) 
      ? 'accuracy' 
      : 'r2';

    return runsList
      .filter(r => r.status === 'success' || r.status === 'complete')
      .map(r => ({
        name: `${r.model_name}_${r.mlflow_run_id.slice(0, 4)}`,
        Score: r.metrics[metricKey] || 0
      }));
  };

  const chartData = getChartData();

  return (
    <div className="flex flex-col lg:flex-row gap-6 min-h-[82vh] overflow-hidden">
      {/* Sidebar: Experiments List */}
      <div className="w-full lg:w-80 flex-shrink-0 flex flex-col rounded-2xl border border-white/10 bg-slate-950/40 p-4 backdrop-blur-xl">
        <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-4 pb-2 border-b border-white/5">
          <Layers className="h-4 w-4 text-cyan-400" />
          Experiment Runs
        </h2>

        {loadingExps ? (
          <div className="flex flex-col items-center justify-center py-12 gap-2">
            <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
            <p className="text-xs text-slate-500">Loading experiments...</p>
          </div>
        ) : experimentsList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <Layers className="h-8 w-8 text-slate-600 mb-2" />
            <p className="text-sm text-slate-400 font-medium">No Experiments Found</p>
            <p className="text-xs text-slate-500 mt-1">Train models on the Train page to initiate experiments</p>
          </div>
        ) : (
          <div className="space-y-2 overflow-y-auto max-h-[70vh] pr-1 no-scrollbar">
            {experimentsList.map((item) => (
              <div
                key={item.id}
                onClick={() => handleSelectExperiment(item)}
                className={`flex flex-col rounded-xl p-3 border transition-all cursor-pointer ${
                  selectedExperiment?.id === item.id
                    ? 'bg-cyan-500/15 border-cyan-400/35 ring-1 ring-cyan-500/25'
                    : 'bg-white/5 border-white/5 hover:bg-white/10'
                }`}
              >
                <p className="text-sm font-semibold text-white truncate">{item.name}</p>
                <p className="text-[10px] uppercase tracking-wider text-slate-400 mt-1 capitalize">
                  {item.problem_type.replace('_', ' ')} • Target: {item.target_column}
                </p>
                <p className="text-[10px] text-slate-500 mt-1.5 flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {new Date(item.created_at).toLocaleDateString()}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Area: Runs Comparer */}
      <div className="flex-1 flex flex-col min-w-0">
        {selectedExperiment ? (
          loadingRuns ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 bg-slate-900/10 border border-white/5 rounded-2xl">
              <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
              <p className="text-sm text-slate-400">Loading experiment runs...</p>
            </div>
          ) : (
            <div className="space-y-6 animate-fade-in overflow-y-auto max-h-[82vh] pr-1">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">{selectedExperiment.name}</h1>
                  <p className="text-xs text-slate-400 mt-1">
                    Problem Type: <span className="text-white capitalize">{selectedExperiment.problem_type.replace('_', ' ')}</span> • 
                    Target: <span className="text-white font-semibold">{selectedExperiment.target_column}</span>
                  </p>
                </div>
              </div>

              {/* Acc/R2 chart comparison */}
              {chartData.length > 0 && (
                <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-5 backdrop-blur-xl">
                  <h3 className="text-xs font-semibold uppercase text-slate-400 tracking-wider mb-4">
                    Experiment Performance Comparison ({['classification', 'binary_classification'].includes(selectedExperiment.problem_type) ? 'Accuracy' : 'R2 Score'})
                  </h3>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                        <YAxis stroke="#94a3b8" fontSize={11} domain={[0, 1]} />
                        <Tooltip 
                          contentStyle={{ backgroundColor: '#020617', borderColor: '#334155', color: '#fff' }}
                          itemStyle={{ color: '#22d3ee' }}
                        />
                        <Bar dataKey="Score" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Runs Table */}
              <div className="rounded-2xl border border-white/10 bg-slate-900/30 p-5 backdrop-blur-xl">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-cyan-400" />
                  Runs Registry
                </h3>

                {runsList.length === 0 ? (
                  <div className="text-center py-8">
                    <AlertCircle className="h-8 w-8 text-slate-600 mx-auto mb-2" />
                    <p className="text-sm text-slate-400">No runs found for this experiment</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-white/10">
                    <table className="w-full text-left text-xs text-slate-300 border-collapse">
                      <thead className="bg-slate-950/80 border-b border-white/10 text-white font-semibold">
                        <tr>
                          <th className="p-3">Model Candidate</th>
                          <th className="p-3">MLflow Run ID</th>
                          <th className="p-3">Metrics</th>
                          <th className="p-3">Status</th>
                          <th className="p-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {runsList.map(run => (
                          <tr key={run.id} className="hover:bg-white/5">
                            <td className="p-3 font-semibold text-white">
                              {run.model_name}
                            </td>
                            <td className="p-3 font-mono text-[10px] text-slate-500">
                              {run.mlflow_run_id}
                            </td>
                            <td className="p-3">
                              <div className="flex flex-wrap gap-1.5 max-w-sm">
                                {run.metrics && Object.entries(run.metrics).map(([k, v]) => (
                                  <span key={k} className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400 font-mono">
                                    {k}: {typeof v === 'number' ? v.toFixed(4) : v}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="p-3">
                              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                run.status === 'success' || run.status === 'complete'
                                  ? 'bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/20'
                                  : 'bg-rose-500/10 text-rose-300 ring-1 ring-rose-500/20'
                              }`}>
                                {run.status === 'success' || run.status === 'complete' ? (
                                  <CheckCircle2 className="h-3 w-3" />
                                ) : (
                                  <XCircle className="h-3 w-3" />
                                )}
                                {run.status}
                              </span>
                            </td>
                            <td className="p-3 text-right">
                              {run.status === 'success' && (
                                <button
                                  onClick={() => handleOpenRetrainModal(run)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 border border-white/5 px-2.5 py-1 text-slate-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  Retrain
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 border border-white/10 rounded-3xl bg-slate-900/20 backdrop-blur-xl">
            <Layers className="h-10 w-10 text-slate-600 mb-2" />
            <h2 className="text-lg font-bold text-white">Select an Experiment</h2>
            <p className="text-xs text-slate-400 mt-1">Choose an experiment from the left list to evaluate runs.</p>
          </div>
        )}
      </div>

      {/* Retrain Modal */}
      {showRetrainModal && selectedRunToRetrain && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-slate-950 p-6 space-y-6 shadow-[0_25px_50px_-12px_rgba(0,0,0,0.6)]">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Settings2 className="h-5 w-5 text-cyan-400" />
                Retrain Model: {selectedRunToRetrain.model_name}
              </h3>
              <button 
                onClick={() => setShowRetrainModal(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleStartRetrain} className="space-y-4">
              {/* Optional Dataset selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Target Dataset (Optional override)
                </label>
                <select
                  value={newDatasetId}
                  onChange={(e) => setNewDatasetId(e.target.value)}
                  className="w-full text-xs rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-white outline-none focus:border-cyan-400/50"
                >
                  <option value="">-- Use Original Dataset --</option>
                  {datasetsOptions.map(ds => (
                    <option key={ds.id} value={ds.id}>{ds.name} ({ds.row_count} rows)</option>
                  ))}
                </select>
              </div>

              {/* Hyperparameter text JSON input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex justify-between">
                  <span>Model Hyperparameters (JSON)</span>
                  <span className="text-[10px] text-slate-500 font-mono">Editable</span>
                </label>
                <textarea
                  rows={6}
                  required
                  value={hyperparamsText}
                  onChange={(e) => setHyperparamsText(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 p-3 font-mono text-xs text-slate-300 outline-none focus:border-cyan-400/50 focus:bg-slate-900/40"
                  placeholder='{ "n_estimators": 120, "max_depth": 5 }'
                />
              </div>

              <div className="flex gap-3 justify-end pt-3">
                <button
                  type="button"
                  onClick={() => setShowRetrainModal(false)}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRetrain}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-5 py-2.5 text-xs font-semibold text-white transition-all hover:scale-[1.02] disabled:opacity-50 cursor-pointer"
                >
                  {submittingRetrain ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Retraining...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Start Retraining
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default Experiments;
