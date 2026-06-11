import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { 
  listModels, 
  predictWithModel, 
  bulkPredictWithModel, 
  getDataset 
} from '../services/api';
import api from '../services/api';
import { 
  Cpu, 
  Layers, 
  Sliders, 
  BarChart3, 
  Play, 
  FileSpreadsheet, 
  Download, 
  AlertTriangle, 
  CheckCircle, 
  TrendingUp, 
  Loader2 
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  CartesianGrid, 
  XAxis, 
  YAxis, 
  Tooltip, 
  Legend, 
  AreaChart, 
  Area 
} from 'recharts';

function Predict() {
  const { notify } = useOutletContext();

  const [modelsList, setModelsList] = useState([]);
  const [selectedModel, setSelectedModel] = useState(null);
  const [selectedDatasetInfo, setSelectedDatasetInfo] = useState(null);
  const [loadingModels, setLoadingModels] = useState(true);

  // Active Tab
  const [activeTab, setActiveTab] = useState('single'); // 'single' or 'bulk'

  // Single Prediction States
  const [singleInputs, setSingleInputs] = useState({});
  const [singleResult, setSingleResult] = useState(null);
  const [submittingSingle, setSubmittingSingle] = useState(false);

  // Bulk / Drift States
  const [bulkFile, setBulkFile] = useState(null);
  const [bulkResult, setBulkResult] = useState(null);
  const [submittingBulk, setSubmittingBulk] = useState(false);
  const [activeDriftFeature, setActiveDriftFeature] = useState(null);

  // Fetch models on load
  useEffect(() => {
    fetchModels();
  }, []);

  const fetchModels = async () => {
    try {
      const list = await listModels();
      setModelsList(list);
      if (list.length > 0) {
        handleSelectModel(list[0]);
      }
    } catch (err) {
      console.error(err);
      notify('Failed to load trained models list', 'error');
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSelectModel = async (model) => {
    setSelectedModel(model);
    setSingleResult(null);
    setBulkResult(null);
    setBulkFile(null);
    setSingleInputs({});
    setSelectedDatasetInfo(null);
    setActiveDriftFeature(null);

    // Fetch dataset details to build the dynamic form options
    try {
      const datasetDetails = await getDataset(model.dataset_id);
      setSelectedDatasetInfo(datasetDetails);
    } catch (err) {
      console.error('Failed to load source dataset metadata', err);
    }
  };

  // Build default form inputs once dataset info is loaded
  useEffect(() => {
    if (selectedModel && selectedDatasetInfo) {
      const defaultInputs = {};
      selectedModel.features?.forEach(feat => {
        const featType = selectedDatasetInfo.stats?.[feat]?.type || 'numeric';
        if (featType === 'boolean') {
          defaultInputs[feat] = 'False';
        } else if (featType === 'categorical') {
          const topVals = selectedDatasetInfo.stats?.[feat]?.top_values || {};
          const categories = Object.keys(topVals);
          defaultInputs[feat] = categories[0] || '';
        } else {
          defaultInputs[feat] = '';
        }
      });
      setSingleInputs(defaultInputs);
    }
  }, [selectedModel, selectedDatasetInfo]);

  // Handle single record prediction submission
  const handleSinglePredict = async (e) => {
    e.preventDefault();
    if (!selectedModel) return;

    setSubmittingSingle(true);
    setSingleResult(null);

    try {
      // Cast numerical inputs correctly
      const formattedInputs = {};
      Object.entries(singleInputs).forEach(([key, val]) => {
        const type = selectedDatasetInfo?.stats?.[key]?.type || 'numeric';
        if (type === 'numeric') {
          formattedInputs[key] = val === '' ? 0.0 : Number(val);
        } else if (type === 'boolean') {
          formattedInputs[key] = val === 'True' || val === true;
        } else {
          formattedInputs[key] = val;
        }
      });

      const response = await predictWithModel(selectedModel.id, formattedInputs);
      setSingleResult(response.predictions);
      notify('Prediction generated successfully!');
    } catch (err) {
      console.error(err);
      notify(err.response?.data?.detail || 'Failed to generate single prediction', 'error');
    } finally {
      setSubmittingSingle(false);
    }
  };

  // Handle bulk dataset upload prediction + drift
  const handleBulkPredict = async (e) => {
    e.preventDefault();
    if (!selectedModel || !bulkFile) return;

    setSubmittingBulk(true);
    setBulkResult(null);
    setActiveDriftFeature(null);

    try {
      const data = await bulkPredictWithModel(selectedModel.id, bulkFile);
      setBulkResult(data);
      notify('Bulk prediction and data drift analysis complete!');
      
      // Select the first feature by default for drift visualization
      const features = Object.keys(data.drift_report?.features || {});
      if (features.length > 0) {
        setActiveDriftFeature(features[0]);
      }
    } catch (err) {
      console.error(err);
      notify(err.response?.data?.detail || 'Bulk prediction failed', 'error');
    } finally {
      setSubmittingBulk(false);
    }
  };

  // Download prediction CSV securely with Authorization headers
  const handleDownloadPredictions = async (filename) => {
    try {
      const response = await api.get(`/predict/download/${filename}`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      console.error(err);
      notify('Failed to download prediction file', 'error');
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-6 min-h-[82vh] overflow-hidden">
      {/* Sidebar: Models selection list */}
      <div className="w-full lg:w-80 flex-shrink-0 flex flex-col rounded-2xl border border-white/10 bg-slate-950/40 p-4 backdrop-blur-xl">
        <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-4 pb-2 border-b border-white/5">
          <Cpu className="h-4 w-4 text-cyan-400" />
          Active Model Models
        </h2>

        {loadingModels ? (
          <div className="flex flex-col items-center justify-center py-12 gap-2">
            <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
            <p className="text-xs text-slate-500">Loading models...</p>
          </div>
        ) : modelsList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <Layers className="h-8 w-8 text-slate-600 mb-2" />
            <p className="text-sm text-slate-400 font-medium">No Models Found</p>
            <p className="text-xs text-slate-500 mt-1">Deploy models by completing training experiments</p>
          </div>
        ) : (
          <div className="space-y-2 overflow-y-auto max-h-[70vh] pr-1 no-scrollbar">
            {modelsList.map((model) => (
              <div
                key={model.id}
                onClick={() => handleSelectModel(model)}
                className={`flex flex-col rounded-xl p-3 border transition-all cursor-pointer ${
                  selectedModel?.id === model.id
                    ? 'bg-cyan-500/15 border-cyan-400/35 ring-1 ring-cyan-500/25'
                    : 'bg-white/5 border-white/5 hover:bg-white/10'
                }`}
              >
                <div className="flex justify-between items-start gap-1">
                  <p className="text-sm font-semibold text-white truncate">{model.model_name}</p>
                  {model.is_best && (
                    <span className="rounded-md bg-emerald-500/25 px-1 py-0.2 text-[8px] font-bold text-emerald-300 ring-1 ring-emerald-400/30 uppercase">
                      Best
                    </span>
                  )}
                </div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400 mt-1 truncate">
                  Exp: {model.experiment_name}
                </p>
                <p className="text-[10px] text-slate-500 mt-1 capitalize">
                  Type: {model.problem_type.replace('_', ' ')} • Target: {model.target_column}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {selectedModel ? (
          <div className="space-y-6 overflow-y-auto max-h-[82vh] pr-1">
            {/* Model Summary Board */}
            <div className="rounded-2xl border border-white/10 bg-slate-900/30 p-5 backdrop-blur-xl flex flex-wrap gap-6 justify-between items-center">
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight">{selectedModel.model_name}</h1>
                <p className="text-xs text-slate-400 mt-1">
                  Deployed model in Experiment <span className="text-cyan-400 font-semibold">{selectedModel.experiment_name}</span>.
                </p>
              </div>
              <div className="flex gap-4">
                <div className="bg-white/5 border border-white/5 rounded-xl px-4 py-2 text-center min-w-[100px]">
                  <p className="text-[10px] text-slate-400 uppercase tracking-wider">Problem Type</p>
                  <p className="text-sm font-bold text-white capitalize mt-0.5">{selectedModel.problem_type.replace('_', ' ')}</p>
                </div>
                <div className="bg-white/5 border border-white/5 rounded-xl px-4 py-2 text-center min-w-[100px]">
                  <p className="text-[10px] text-slate-400 uppercase tracking-wider">Target Variable</p>
                  <p className="text-sm font-bold text-cyan-300 mt-0.5">{selectedModel.target_column}</p>
                </div>
              </div>
            </div>

            {/* Tab Toggles */}
            <div className="flex border-b border-white/10">
              <button
                onClick={() => setActiveTab('single')}
                className={`px-5 py-2.5 font-semibold text-sm transition-all border-b-2 flex items-center gap-2 ${
                  activeTab === 'single'
                    ? 'border-cyan-400 text-cyan-300 bg-cyan-500/5'
                    : 'border-transparent text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Sliders className="h-4 w-4" />
                Real-Time Prediction
              </button>
              <button
                onClick={() => setActiveTab('bulk')}
                className={`px-5 py-2.5 font-semibold text-sm transition-all border-b-2 flex items-center gap-2 ${
                  activeTab === 'bulk'
                    ? 'border-cyan-400 text-cyan-300 bg-cyan-500/5'
                    : 'border-transparent text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <BarChart3 className="h-4 w-4" />
                Bulk Predict & Drift Monitor
              </button>
            </div>

            {/* TAB CONTENT: Single Prediction Form */}
            {activeTab === 'single' && (
              <div className="space-y-6">
                <form onSubmit={handleSinglePredict} className="rounded-2xl border border-white/10 bg-slate-900/40 p-5 space-y-6 backdrop-blur-xl">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-2">
                    Enter Feature Variables
                  </h3>

                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {selectedModel.features?.map((feat) => {
                      const featType = selectedDatasetInfo?.stats?.[feat]?.type || 'numeric';
                      const topVals = selectedDatasetInfo?.stats?.[feat]?.top_values || {};
                      const categories = Object.keys(topVals);

                      return (
                        <div key={feat} className="space-y-1.5">
                          <label className="block text-xs font-semibold text-slate-300 truncate" title={feat}>
                            {feat}
                            <span className="text-[10px] text-slate-500 font-mono ml-1 font-normal uppercase">
                              ({featType})
                            </span>
                          </label>
                          
                          {featType === 'boolean' ? (
                            <select
                              value={singleInputs[feat] || 'False'}
                              onChange={(e) => setSingleInputs(prev => ({ ...prev, [feat]: e.target.value }))}
                              className="w-full text-xs rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-white outline-none focus:border-cyan-400/50"
                            >
                              <option value="True">True</option>
                              <option value="False">False</option>
                            </select>
                          ) : featType === 'categorical' ? (
                            <select
                              value={singleInputs[feat] || ''}
                              onChange={(e) => setSingleInputs(prev => ({ ...prev, [feat]: e.target.value }))}
                              className="w-full text-xs rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-white outline-none focus:border-cyan-400/50"
                            >
                              {categories.map(cat => (
                                <option key={cat} value={cat}>{cat}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="number"
                              step="any"
                              value={singleInputs[feat] || ''}
                              onChange={(e) => setSingleInputs(prev => ({ ...prev, [feat]: e.target.value }))}
                              placeholder="0.0"
                              required
                              className="w-full text-xs rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-white outline-none focus:border-cyan-400/50"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex justify-end border-t border-white/5 pt-4">
                    <button
                      type="submit"
                      disabled={submittingSingle}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-6 py-2.5 text-xs font-semibold text-white transition-all hover:scale-[1.02] disabled:opacity-50 cursor-pointer"
                    >
                      {submittingSingle ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Running Inference...
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          Generate Prediction
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {singleResult && (
                  <div className="rounded-2xl border border-emerald-300/30 bg-emerald-500/10 p-6 backdrop-blur-xl animate-fade-in flex items-center gap-4">
                    <div className="rounded-full bg-emerald-500/15 p-3 text-emerald-400">
                      <CheckCircle className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-400 font-bold">Prediction Output</p>
                      <h2 className="text-3xl font-extrabold text-white mt-1">
                        {String(singleResult.prediction)}
                      </h2>
                      {singleResult.probabilities && (
                        <div className="flex gap-4 mt-2">
                          {selectedDatasetInfo?.stats?.[selectedModel.target_column]?.top_values && 
                            Object.keys(selectedDatasetInfo.stats[selectedModel.target_column].top_values).map((val, idx) => (
                              <span key={val} className="text-xs text-slate-400 font-mono">
                                {val}: {(singleResult.probabilities[idx] * 100).toFixed(1)}%
                              </span>
                            ))
                          }
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: Bulk dataset upload prediction + drift */}
            {activeTab === 'bulk' && (
              <div className="space-y-6">
                {/* Upload Section */}
                <form onSubmit={handleBulkPredict} className="rounded-2xl border border-white/10 bg-slate-900/40 p-5 space-y-4 backdrop-blur-xl">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-2">
                    Bulk Upload Dataset (CSV)
                  </h3>

                  <div className="flex items-center justify-center w-full">
                    <label className="flex flex-col items-center justify-center w-full h-36 border-2 border-white/10 border-dashed rounded-2xl cursor-pointer bg-slate-950/20 hover:bg-slate-950/40 hover:border-cyan-400/40 transition-all">
                      <div className="flex flex-col items-center justify-center pt-5 pb-6">
                        <FileSpreadsheet className={`h-8 w-8 mb-2 ${bulkFile ? 'text-cyan-400' : 'text-slate-500'}`} />
                        <p className="mb-1 text-sm text-slate-300 font-medium">
                          {bulkFile ? bulkFile.name : 'Select or drop validation dataset'}
                        </p>
                        <p className="text-xs text-slate-500">CSV file with matching feature schema</p>
                      </div>
                      <input 
                        type="file" 
                        accept=".csv" 
                        className="hidden" 
                        onChange={(e) => setBulkFile(e.target.files[0])} 
                      />
                    </label>
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    {bulkFile && (
                      <button
                        type="button"
                        onClick={() => setBulkFile(null)}
                        className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-all cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={!bulkFile || submittingBulk}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-6 py-2.5 text-xs font-semibold text-white transition-all hover:scale-[1.02] disabled:opacity-50 cursor-pointer"
                    >
                      {submittingBulk ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Analyzing Drift...
                        </>
                      ) : (
                        <>
                          <TrendingUp className="h-3.5 w-3.5" />
                          Predict & Verify Drift
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {/* Bulk Drift Dashboard */}
                {bulkResult && (
                  <div className="space-y-6 animate-fade-in">
                    {/* Summary Alert banner */}
                    <div className={`rounded-2xl border p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 backdrop-blur-xl ${
                      bulkResult.drift_report.overall_status === 'critical'
                        ? 'bg-rose-500/10 border-rose-400/30'
                        : bulkResult.drift_report.overall_status === 'warning'
                          ? 'bg-amber-500/10 border-amber-400/30'
                          : 'bg-emerald-500/10 border-emerald-400/30'
                    }`}>
                      <div className="flex items-center gap-3">
                        <div className={`rounded-full p-2.5 ${
                          bulkResult.drift_report.overall_status === 'critical'
                            ? 'bg-rose-500/15 text-rose-400'
                            : bulkResult.drift_report.overall_status === 'warning'
                              ? 'bg-amber-500/15 text-amber-400'
                              : 'bg-emerald-500/15 text-emerald-400'
                        }`}>
                          {bulkResult.drift_report.overall_status === 'no_drift' ? (
                            <CheckCircle className="h-6 w-6" />
                          ) : (
                            <AlertTriangle className="h-6 w-6" />
                          )}
                        </div>
                        <div>
                          <h3 className="text-md font-bold text-white">
                            Drift Status: {
                              bulkResult.drift_report.overall_status === 'critical'
                                ? 'Critical Shift Detected'
                                : bulkResult.drift_report.overall_status === 'warning'
                                  ? 'Moderate Drift Warning'
                                  : 'Data Distribution Stable'
                            }
                          </h3>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {bulkResult.drift_report.drifted_features_count} out of {bulkResult.drift_report.total_features_count} features show significant statistical shift ({bulkResult.drift_report.drift_percentage.toFixed(0)}%).
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={() => handleDownloadPredictions(bulkResult.predictions_filename)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 text-slate-950 px-4 py-2.5 text-xs font-semibold hover:bg-cyan-300 transition-all cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Predictions ({bulkResult.total_records} rows)
                      </button>
                    </div>

                    {/* Columns Drift List + Distribution chart panel */}
                    <div className="flex flex-col lg:flex-row gap-6">
                      {/* Left list */}
                      <div className="w-full lg:w-96 rounded-2xl border border-white/10 bg-slate-900/40 p-4 backdrop-blur-xl flex flex-col">
                        <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 pb-2 border-b border-white/5">
                          Features Data Drift
                        </h4>
                        
                        <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1 no-scrollbar">
                          {Object.entries(bulkResult.drift_report.features).map(([name, data]) => (
                            <div
                              key={name}
                              onClick={() => setActiveDriftFeature(name)}
                              className={`flex justify-between items-center p-2.5 rounded-xl border transition-all cursor-pointer ${
                                activeDriftFeature === name
                                  ? 'bg-cyan-400/10 border-cyan-400/30'
                                  : 'bg-white/5 border-white/5 hover:bg-white/10'
                              }`}
                            >
                              <div className="min-w-0 pr-2">
                                <p className="text-xs font-bold text-white truncate">{name}</p>
                                <p className="text-[10px] text-slate-500 mt-0.5">
                                  PSI: {data.drift_score.toFixed(3)}
                                </p>
                              </div>
                              
                              <span className={`inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold ${
                                data.drift_detected
                                  ? 'bg-rose-500/10 text-rose-300 border border-rose-500/20'
                                  : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                              }`}>
                                {data.drift_detected ? 'Shifted' : 'Stable'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Distribution chart panel */}
                      <div className="flex-1 rounded-2xl border border-white/10 bg-slate-900/30 p-5 backdrop-blur-xl flex flex-col min-w-0">
                        {activeDriftFeature && bulkResult.drift_report.features[activeDriftFeature] ? (
                          <div className="flex-1 flex flex-col">
                            <div className="flex justify-between items-start mb-4">
                              <div>
                                <h4 className="text-sm font-bold text-white truncate">
                                  Distribution Comparison: {activeDriftFeature}
                                </h4>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  Metric: {bulkResult.drift_report.features[activeDriftFeature].stat_metric} • 
                                  Score: {bulkResult.drift_report.features[activeDriftFeature].drift_score.toFixed(4)} • 
                                  p-value: {bulkResult.drift_report.features[activeDriftFeature].p_value.toFixed(4)}
                                </p>
                              </div>
                              <span className={`rounded-xl px-2.5 py-1 text-xs font-bold border ${
                                bulkResult.drift_report.features[activeDriftFeature].drift_detected
                                  ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              }`}>
                                {bulkResult.drift_report.features[activeDriftFeature].drift_detected 
                                  ? 'Drift Detected' 
                                  : 'Data Stable'
                                }
                              </span>
                            </div>

                            <div className="h-60 mt-2 flex-1">
                              <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={bulkResult.drift_report.features[activeDriftFeature].distribution}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={9} interval={0} tickLine={false} />
                                  <YAxis stroke="#94a3b8" fontSize={9} />
                                  <Tooltip
                                    contentStyle={{ backgroundColor: '#020617', borderColor: '#334155', color: '#fff' }}
                                    itemStyle={{ fontSize: 11 }}
                                  />
                                  <Legend wrapperStyle={{ fontSize: 11 }} />
                                  <Bar dataKey="baseline" name="Baseline (Train)" fill="#6366f1" radius={[3, 3, 0, 0]} opacity={0.8} />
                                  <Bar dataKey="target" name="Target (Inference)" fill="#22d3ee" radius={[3, 3, 0, 0]} opacity={0.8} />
                                </BarChart>
                              </ResponsiveContainer>
                            </div>
                          </div>
                        ) : (
                          <div className="flex-1 flex flex-col items-center justify-center py-16 text-center">
                            <BarChart3 className="h-10 w-10 text-slate-600 mb-2" />
                            <p className="text-sm text-slate-400 font-medium">Select a feature</p>
                            <p className="text-xs text-slate-500 mt-1">Select a feature from the left panel to inspect distribution shift charts</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 border border-white/10 rounded-3xl bg-slate-900/20 backdrop-blur-xl">
            <Cpu className="h-10 w-10 text-slate-600 mb-2" />
            <h2 className="text-lg font-bold text-white">Select a Model</h2>
            <p className="text-xs text-slate-400 mt-1">Select a deployed model from the left sidebar to generate real-time predictions or run drift monitors.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default Predict;
