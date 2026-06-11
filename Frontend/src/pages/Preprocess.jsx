import { useEffect, useState } from 'react';
import { useOutletContext, useNavigate, Link } from 'react-router-dom';
import { recommendPipeline, applyPipeline } from '../services/api';
import { 
  Sparkles, 
  Settings, 
  AlertCircle, 
  Loader2, 
  Play, 
  CheckCircle2, 
  Layers, 
  Table, 
  ArrowRight, 
  Sliders, 
  EyeOff, 
  Eye 
} from 'lucide-react';

function Preprocess() {
  const { session, setSession, notify } = useOutletContext();
  const navigate = useNavigate();

  const dataset = session.selectedDataset;
  const datasetId = session.dataset_id;

  const [targetColumn, setTargetColumn] = useState('');
  const [loadingRec, setLoadingRec] = useState(false);
  const [recommendation, setRecommendation] = useState(null);
  
  // Local state for modified column settings
  const [columnConfigs, setColumnConfigs] = useState({});
  
  // Apply pipeline states
  const [submittingApply, setSubmittingApply] = useState(false);
  const [applyResult, setApplyResult] = useState(null);

  // If there's an active dataset, pre-set the target column if it's stored in session
  useEffect(() => {
    if (session.targetColumn) {
      setTargetColumn(session.targetColumn);
    }
  }, [session.targetColumn]);

  const handleFetchRecommendation = async (target) => {
    if (!target) return;
    setLoadingRec(true);
    setApplyResult(null);
    try {
      const rec = await recommendPipeline({ dataset_id: datasetId, target_column: target });
      setRecommendation(rec);
      
      // Initialize column configs from recommendation
      const initialConfigs = {};
      rec.columns.forEach(col => {
        initialConfigs[col.name] = {
          name: col.name,
          detected_type: col.detected_type,
          exclude: col.exclude,
          imputer: col.recommended_imputer || 'none',
          scaler: col.recommended_scaler || 'none',
          encoder: col.recommended_encoder || 'none',
          vectorizer: col.recommended_vectorizer || 'none',
          action: col.recommended_action || 'none'
        };
      });
      setColumnConfigs(initialConfigs);
    } catch (err) {
      console.error(err);
      notify(err.response?.data?.detail || 'Failed to load pipeline recommendations', 'error');
    } finally {
      setLoadingRec(false);
    }
  };

  const handleTargetChange = (e) => {
    const target = e.target.value;
    setTargetColumn(target);
    handleFetchRecommendation(target);
  };

  const handleColumnConfigChange = (colName, key, value) => {
    setColumnConfigs(prev => ({
      ...prev,
      [colName]: {
        ...prev[colName],
        [key]: value
      }
    }));
  };

  const handleApplyPipeline = async () => {
    setSubmittingApply(true);
    try {
      // Re-structure column config list for API payload
      const pipeline_config = {
        problem_type: recommendation.problem_type,
        columns: Object.values(columnConfigs)
      };

      const result = await applyPipeline({
        dataset_id: datasetId,
        target_column: targetColumn,
        pipeline_config
      });

      setApplyResult(result);
      notify('Preprocessing pipeline applied successfully!');
    } catch (err) {
      console.error(err);
      notify(err.response?.data?.detail || 'Failed to apply preprocessing pipeline', 'error');
    } finally {
      setSubmittingApply(false);
    }
  };

  const handleProceedToTrain = () => {
    // Save to global session
    setSession(prev => ({
      ...prev,
      pipeline_id: applyResult.pipeline_id,
      targetColumn: targetColumn,
      problemType: recommendation.problem_type,
      preprocessingSummary: {
        processed_shape: applyResult.processed_shape,
        feature_count: applyResult.feature_names.length
      }
    }));
    navigate('/train');
  };

  if (!datasetId || !dataset) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center p-6 border border-white/10 rounded-3xl bg-slate-900/20 backdrop-blur-xl">
        <AlertCircle className="h-12 w-12 text-slate-500 mb-3" />
        <h2 className="text-xl font-bold text-white">No Dataset Selected</h2>
        <p className="text-sm text-slate-400 mt-2 max-w-sm">
          Please select or ingest a CSV dataset in the Datasets section before configuring the preprocessing pipeline.
        </p>
        <Link 
          to="/datasets" 
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition-all hover:scale-[1.02] hover:shadow-[0_0_20px_rgba(34,211,238,0.25)]"
        >
          Go to Datasets
        </Link>
      </div>
    );
  }

  const columnsList = Object.keys(dataset.columns);

  return (
    <div className="space-y-8 animate-fade-in max-h-[82vh] overflow-y-auto pr-1">
      <div>
        <h1 className="text-3xl font-bold text-white tracking-tight flex items-center gap-2">
          <Settings className="h-7 w-7 text-cyan-400" />
          Feature Preprocessing
        </h1>
        <p className="mt-2 text-slate-400">
          Build a robust feature pipeline. Define imputation, encoding, and scaling per column.
        </p>
      </div>

      {/* Target & Problem Type selector */}
      <div className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-1 rounded-2xl border border-white/10 bg-slate-950/40 p-6 backdrop-blur-xl space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Select Target Column
            </label>
            <select
              value={targetColumn}
              onChange={handleTargetChange}
              className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-2.5 text-sm text-white outline-none transition-all focus:border-cyan-400/50"
            >
              <option value="">-- Choose target --</option>
              {columnsList.map(col => (
                <option key={col} value={col}>{col}</option>
              ))}
            </select>
          </div>
          
          <div className="rounded-xl bg-white/5 p-4 border border-white/5 text-xs space-y-1">
            <p className="text-slate-400 font-semibold uppercase text-[10px]">Active Dataset</p>
            <p className="text-white font-semibold">{dataset.name}</p>
            <p className="text-slate-500">{dataset.row_count} rows • {dataset.column_count} columns</p>
          </div>
        </div>

        {/* Problem type and info card */}
        <div className="md:col-span-2 rounded-2xl border border-white/10 bg-slate-950/40 p-6 backdrop-blur-xl flex flex-col justify-center">
          {loadingRec ? (
            <div className="flex flex-col items-center justify-center py-6 gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
              <p className="text-xs text-slate-400">Inferring task details & pipeline recommendations...</p>
            </div>
          ) : recommendation ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Predicted Problem Type</p>
                  <h3 className="text-xl font-bold text-white capitalize mt-1 flex items-center gap-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
                    {recommendation.problem_type.replace('_', ' ')}
                  </h3>
                </div>
              </div>

              {/* Class Balance or Reg Distribution */}
              {recommendation.target_info.class_balance ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-400 uppercase">Class Balance Distribution</p>
                  <div className="flex h-3 overflow-hidden rounded-full bg-white/10">
                    {Object.entries(recommendation.target_info.class_balance).map(([label, pct], idx) => {
                      const colors = ['bg-cyan-500', 'bg-indigo-500', 'bg-purple-500', 'bg-pink-500'];
                      const col = colors[idx % colors.length];
                      return (
                        <div 
                          key={label}
                          style={{ width: `${pct * 100}%` }}
                          className={`${col} h-full`}
                          title={`Class ${label}: ${(pct * 100).toFixed(1)}%`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs font-mono">
                    {Object.entries(recommendation.target_info.class_balance).map(([label, pct], idx) => {
                      const textColors = ['text-cyan-300', 'text-indigo-300', 'text-purple-300', 'text-pink-300'];
                      const col = textColors[idx % textColors.length];
                      return (
                        <div key={label} className="flex items-center gap-1.5">
                          <span className={`inline-block w-2 h-2 rounded-full ${col.replace('text-', 'bg-')}`} />
                          <span className={col}>{label}: {(pct * 100).toFixed(1)}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {Object.entries(recommendation.target_info.distribution).map(([key, val]) => (
                    <div key={key} className="rounded-xl bg-white/5 p-3 border border-white/5 font-mono">
                      <p className="text-[10px] uppercase text-slate-500">{key}</p>
                      <p className="text-sm font-semibold text-cyan-300 mt-0.5">{val.toFixed(4)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-6">
              <Sliders className="h-8 w-8 text-slate-600 mx-auto mb-2" />
              <p className="text-sm text-slate-400">Please select a target column to load recommendations</p>
            </div>
          )}
        </div>
      </div>

      {recommendation && !applyResult && (
        /* Preprocessing pipeline configuration cards */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Layers className="h-4 w-4 text-cyan-400" />
              Feature Pipeline Steps
            </h2>
            <span className="text-xs text-slate-500">Configure parameters per column</span>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {recommendation.columns.map((col) => {
              const currentCfg = columnConfigs[col.name] || {};
              const isExcluded = currentCfg.exclude;

              return (
                <div 
                  key={col.name}
                  className={`rounded-2xl border p-5 transition-all flex flex-col justify-between ${
                    isExcluded 
                      ? 'border-white/5 bg-slate-900/10 opacity-55' 
                      : 'border-white/10 bg-slate-900/30 hover:bg-slate-900/40 backdrop-blur-xl'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="overflow-hidden">
                        <p className="font-bold text-white truncate text-sm" title={col.name}>{col.name}</p>
                        <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1.5">
                          <span className={`inline-block rounded px-1 text-[9px] uppercase font-bold ${
                            col.detected_type === 'numeric' ? 'bg-cyan-500/10 text-cyan-300' :
                            col.detected_type === 'categorical' ? 'bg-purple-500/10 text-purple-300' :
                            col.detected_type === 'high_cardinality' ? 'bg-amber-500/10 text-amber-300 font-semibold' :
                            col.detected_type === 'datetime' ? 'bg-indigo-500/10 text-indigo-300' :
                            col.detected_type === 'text' ? 'bg-pink-500/10 text-pink-300' :
                            'bg-emerald-500/10 text-emerald-300'
                          }`}>
                            {col.detected_type.replace('_', ' ')}
                          </span>
                          • Null: {col.null_pct.toFixed(1)}%
                        </p>
                      </div>
                      
                      <button
                        onClick={() => handleColumnConfigChange(col.name, 'exclude', !isExcluded)}
                        className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                          isExcluded 
                            ? 'bg-rose-500/10 border-rose-500/20 text-rose-400' 
                            : 'bg-white/5 border-white/5 text-slate-400 hover:text-white'
                        }`}
                        title={isExcluded ? "Include Column" : "Exclude Column"}
                      >
                        {isExcluded ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>

                    {!isExcluded && (
                      <div className="mt-4 space-y-3">
                        {/* Imputer selector */}
                        {col.options.imputers && (
                          <div className="space-y-1">
                            <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wide">Imputer</label>
                            <select
                              value={currentCfg.imputer}
                              onChange={(e) => handleColumnConfigChange(col.name, 'imputer', e.target.value)}
                              className="w-full text-xs rounded-lg border border-white/5 bg-slate-950 px-2 py-1.5 text-white outline-none"
                            >
                              {col.options.imputers.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>
                        )}

                        {/* Scaler selector */}
                        {col.options.scalers && (
                          <div className="space-y-1">
                            <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wide">Scaling</label>
                            <select
                              value={currentCfg.scaler}
                              onChange={(e) => handleColumnConfigChange(col.name, 'scaler', e.target.value)}
                              className="w-full text-xs rounded-lg border border-white/5 bg-slate-950 px-2 py-1.5 text-white outline-none"
                            >
                              {col.options.scalers.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>
                        )}

                        {/* Encoder selector */}
                        {col.options.encoders && (
                          <div className="space-y-1">
                            <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wide">Encoding</label>
                            <select
                              value={currentCfg.encoder}
                              onChange={(e) => handleColumnConfigChange(col.name, 'encoder', e.target.value)}
                              className="w-full text-xs rounded-lg border border-white/5 bg-slate-950 px-2 py-1.5 text-white outline-none"
                            >
                              {col.options.encoders.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>
                        )}

                        {/* Text Vectorizer selector */}
                        {col.options.vectorizers && (
                          <div className="space-y-1">
                            <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wide">Vectorization</label>
                            <select
                              value={currentCfg.vectorizer}
                              onChange={(e) => handleColumnConfigChange(col.name, 'vectorizer', e.target.value)}
                              className="w-full text-xs rounded-lg border border-white/5 bg-slate-950 px-2 py-1.5 text-white outline-none"
                            >
                              {col.options.vectorizers.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>
                        )}

                        {/* Actions selector (datetime/boolean) */}
                        {col.options.actions && (
                          <div className="space-y-1">
                            <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wide">Action</label>
                            <select
                              value={currentCfg.action}
                              onChange={(e) => handleColumnConfigChange(col.name, 'action', e.target.value)}
                              className="w-full text-xs rounded-lg border border-white/5 bg-slate-950 px-2 py-1.5 text-white outline-none"
                            >
                              {col.options.actions.map(opt => (
                                <option key={opt} value={opt}>{opt.replace('_', ' ')}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 flex justify-end">
            <button
              onClick={handleApplyPipeline}
              disabled={submittingApply}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 px-6 py-3 text-sm font-semibold text-white transition-all hover:scale-[1.02] hover:shadow-[0_0_20px_rgba(34,211,238,0.25)] disabled:opacity-50 cursor-pointer"
            >
              {submittingApply ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Applying Pipeline...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  Apply Pipeline Configuration
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {applyResult && (
        /* Render success metrics and next triggers */
        <div className="rounded-3xl border border-emerald-500/25 bg-emerald-500/5 p-6 space-y-6 animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="rounded-full bg-emerald-500/20 p-2 text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Pipeline Compiled Successfully</h2>
              <p className="text-xs text-slate-400">Fit completed and bundle joblib artifact stored</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
            <div className="rounded-2xl border border-white/5 bg-slate-900/40 p-4 font-mono">
              <p className="text-[10px] uppercase text-slate-500">Processed Shape (Train)</p>
              <p className="mt-1 text-lg font-bold text-white">{applyResult.processed_shape[0]} rows x {applyResult.processed_shape[1]} cols</p>
            </div>
            <div className="rounded-2xl border border-white/5 bg-slate-900/40 p-4 font-mono">
              <p className="text-[10px] uppercase text-slate-500">Features Count Out</p>
              <p className="mt-1 text-lg font-bold text-white">{applyResult.feature_names.length}</p>
            </div>
            <div className="rounded-2xl border border-white/5 bg-slate-900/40 p-4 font-mono col-span-1">
              <p className="text-[10px] uppercase text-slate-500">Pipeline ID</p>
              <p className="mt-1 text-xs text-slate-400 truncate">{applyResult.pipeline_id}</p>
            </div>
          </div>

          {applyResult.class_distribution && Object.keys(applyResult.class_distribution).length > 0 && (
            <div className="rounded-2xl border border-white/5 bg-slate-900/20 p-4">
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Class Distribution (Train Split)</h4>
              <div className="flex flex-wrap gap-4 text-xs font-mono">
                {Object.entries(applyResult.class_distribution).map(([cls, count]) => (
                  <div key={cls} className="rounded bg-white/5 px-3 py-1">
                    "{cls}": <span className="font-semibold text-cyan-300">{count} samples</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Feature Names list */}
          <div className="rounded-2xl border border-white/5 bg-slate-900/20 p-4">
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Table className="h-3.5 w-3.5 text-cyan-400" />
              Final Encoded Feature Columns list ({applyResult.feature_names.length})
            </h4>
            <div className="max-h-[140px] overflow-y-auto rounded-lg bg-slate-950 p-3 border border-white/5 font-mono text-[10px] text-slate-400 grid grid-cols-2 md:grid-cols-4 gap-2">
              {applyResult.feature_names.map((name, idx) => (
                <div key={idx} className="truncate" title={name}>
                  {idx + 1}. <span className="text-slate-300">{name}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              onClick={handleProceedToTrain}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-6 py-3 text-sm font-semibold text-white transition-all hover:scale-[1.02] hover:shadow-[0_0_20px_rgba(16,185,129,0.3)] cursor-pointer animate-bounce"
            >
              Proceed to Training
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default Preprocess;
