import { useState, useEffect } from 'react';
import { useNavigate, useOutletContext, Link } from 'react-router-dom';
import { trainModels } from '../services/api';
import { 
  Play, 
  Cpu, 
  CheckCircle2, 
  XCircle, 
  Loader2, 
  Award, 
  Sparkles, 
  ArrowRight, 
  AlertCircle, 
  Layers 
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

function Train() {
  const navigate = useNavigate();
  const { session, setSession, notify } = useOutletContext();
  
  const dataset = session.selectedDataset;
  const pipelineId = session.pipeline_id;
  const targetColumn = session.targetColumn;
  const problemType = session.problemType;

  const [experimentName, setExperimentName] = useState('');
  const [selectedModels, setSelectedModels] = useState([]);
  
  // Training states
  const [trainingStatus, setTrainingStatus] = useState('idle'); // 'idle', 'running', 'complete', 'failed'
  const [trainingModelsProgress, setTrainingModelsProgress] = useState({});
  const [trainingResult, setTrainingResult] = useState(null);

  // Initialize experiment name & models list
  useEffect(() => {
    if (dataset) {
      const dateStr = new Date().toISOString().slice(0, 10);
      setExperimentName(`Exp_${dataset.name.replace(/\.[^/.]+$/, "")}_${dateStr}`);
    }
    
    // Checkboxes default values based on classification vs regression
    if (problemType) {
      if (['classification', 'binary_classification'].includes(problemType)) {
        setSelectedModels(['LogisticRegression', 'RandomForest', 'XGBoost', 'DecisionTree', 'GradientBoosting', 'SVM']);
      } else {
        setSelectedModels(['LinearRegression', 'RandomForest', 'XGBoost', 'DecisionTree', 'GradientBoosting', 'SVM']);
      }
    }
  }, [dataset, problemType]);

  const handleModelCheckboxChange = (model) => {
    setSelectedModels(prev => 
      prev.includes(model) ? prev.filter(m => m !== model) : [...prev, model]
    );
  };

  const handleStartTraining = async () => {
    if (!experimentName.trim()) {
      notify('Please enter an experiment name', 'error');
      return;
    }
    if (selectedModels.length === 0) {
      notify('Select at least one model to train', 'error');
      return;
    }

    setTrainingStatus('running');
    setTrainingResult(null);
    
    // Initialize training progress status for models
    const progress = {};
    selectedModels.forEach(model => {
      progress[model] = 'running';
    });
    setTrainingModelsProgress(progress);

    try {
      const result = await trainModels({
        dataset_id: session.dataset_id,
        pipeline_id: pipelineId,
        experiment_name: experimentName.trim(),
        target_column: targetColumn,
        problem_type: problemType,
        models_to_train: selectedModels
      });

      // Mark all selected models as success
      const completedProgress = {};
      selectedModels.forEach(model => {
        completedProgress[model] = 'success';
      });
      setTrainingModelsProgress(completedProgress);

      setTrainingResult(result);
      setTrainingStatus('complete');
      notify(`AutoML training finished! Best model: ${result.best_model_name}`);
      
      // Update local storage session
      setSession(prev => ({
        ...prev,
        trainResult: result,
        stats: {
          ...(prev.stats || {}),
          totalTrainingRuns: (prev.stats?.totalTrainingRuns || 0) + 1,
          lastModel: result.best_model_name
        }
      }));
    } catch (err) {
      console.error(err);
      setTrainingStatus('failed');
      notify(err.response?.data?.detail || 'AutoML training failed', 'error');
      
      // Mark models progress as failed
      const failedProgress = {};
      selectedModels.forEach(model => {
        failedProgress[model] = 'failed';
      });
      setTrainingModelsProgress(failedProgress);
    }
  };

  // Redirect to preprocess page if no pipeline is available
  useEffect(() => {
    if (!pipelineId) {
      notify('Please configure and apply your preprocessing pipeline first before initiating model training.', 'error');
      navigate('/preprocess');
    }
  }, [pipelineId, navigate]);

  if (!pipelineId) {
    return null;
  }

  const modelOptions = ['classification', 'binary_classification'].includes(problemType)
    ? ['LogisticRegression', 'RandomForest', 'XGBoost', 'DecisionTree', 'GradientBoosting', 'SVM']
    : ['LinearRegression', 'RandomForest', 'XGBoost', 'DecisionTree', 'GradientBoosting', 'SVM'];

  // Prepare chart data for Recharts
  const chartData = trainingResult?.results?.map(res => {
    const scoreKey = ['classification', 'binary_classification'].includes(problemType) ? 'accuracy' : 'r2';
    return {
      name: res.model_name,
      Score: res.metrics[scoreKey] || 0
    };
  }) || [];

  return (
    <div className="space-y-8 animate-fade-in max-h-[82vh] overflow-y-auto pr-1">
      <div>
        <h1 className="text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
          <Cpu className="h-7 w-7 text-cyan-400" />
          Model Training & AutoML
        </h1>
        <p className="mt-2 text-slate-400">
          Train multiple machine learning model candidates concurrently, evaluate metrics, and track runs in MLflow.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Left column: Setup config */}
        <div className="md:col-span-1 rounded-2xl border border-white/10 bg-slate-950/40 p-6 backdrop-blur-xl space-y-5">
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Experiment Name
            </label>
            <input
              type="text"
              required
              value={experimentName}
              onChange={(e) => setExperimentName(e.target.value)}
              placeholder="e.g. Titanic_Experiment_v1"
              disabled={trainingStatus === 'running'}
              className="w-full rounded-xl border border-white/10 bg-slate-900/50 px-4 py-2.5 text-sm text-white placeholder-slate-600 outline-none focus:border-cyan-400/50"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Select ML Candidates
            </label>
            <div className="space-y-2.5">
              {modelOptions.map(model => (
                <label key={model} className="flex items-center gap-3 text-sm text-slate-300 hover:text-white cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={selectedModels.includes(model)}
                    disabled={trainingStatus === 'running'}
                    onChange={() => handleModelCheckboxChange(model)}
                    className="h-4.5 w-4.5 rounded border-white/10 bg-white/5 text-cyan-400 outline-none focus:ring-0"
                  />
                  {model}
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-white/5 p-4 border border-white/5 text-xs space-y-2">
            <p className="text-slate-400 font-semibold uppercase text-[10px] tracking-wider">Features Specs</p>
            <div className="space-y-1 text-slate-300">
              <p>Target: <span className="text-cyan-300 font-semibold">{targetColumn}</span></p>
              <p>Type: <span className="text-white capitalize">{problemType.replace('_', ' ')}</span></p>
              <p>Pipeline ID: <span className="text-slate-400 font-mono truncate block max-w-full">{pipelineId}</span></p>
            </div>
          </div>

          <button
            onClick={handleStartTraining}
            disabled={trainingStatus === 'running' || selectedModels.length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 py-3 text-sm font-semibold text-white transition-all hover:scale-[1.02] hover:shadow-[0_0_20px_rgba(34,211,238,0.25)] disabled:opacity-50 cursor-pointer"
          >
            {trainingStatus === 'running' ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Training Candidates...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                Run AutoML Training
              </>
            )}
          </button>
        </div>

        {/* Right column: Progress / Results visualization */}
        <div className="md:col-span-2 rounded-2xl border border-white/10 bg-slate-950/40 p-6 backdrop-blur-xl flex flex-col justify-center min-h-[350px]">
          {trainingStatus === 'idle' && (
            <div className="text-center py-12">
              <Layers className="h-10 w-10 text-slate-600 mx-auto mb-3" />
              <p className="text-sm text-slate-400 font-semibold">Ready to Train</p>
              <p className="text-xs text-slate-500 mt-1">Configure options on the left and click Run AutoML Training</p>
            </div>
          )}

          {trainingStatus === 'running' && (
            <div className="space-y-5">
              <h3 className="text-sm font-semibold uppercase text-slate-400 tracking-wider">AutoML Progress Logger</h3>
              <div className="divide-y divide-white/5 border border-white/10 rounded-xl bg-slate-950 p-4">
                {selectedModels.map(model => (
                  <div key={model} className="flex items-center justify-between py-2.5">
                    <span className="text-sm font-semibold text-white">{model}</span>
                    <span className="flex items-center gap-2 text-xs">
                      {trainingModelsProgress[model] === 'running' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                          <span className="text-cyan-400 font-medium">Training...</span>
                        </>
                      ) : (
                        <>
                          <span className="text-slate-500">Queued</span>
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {trainingStatus === 'failed' && (
            <div className="text-center py-12">
              <XCircle className="h-10 w-10 text-rose-500 mx-auto mb-3" />
              <p className="text-sm font-bold text-white">AutoML Job Failed</p>
              <p className="text-xs text-slate-500 mt-1">Check pipeline configurations or dataset constraints.</p>
            </div>
          )}

          {trainingStatus === 'complete' && trainingResult && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex items-center gap-3.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                <div className="rounded-full bg-emerald-500/20 p-2.5 text-emerald-400">
                  <Award className="h-6 w-6 text-yellow-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Best Candidate: {trainingResult.best_model_name}</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Registered in MLflow Registry as Staging model</p>
                </div>
              </div>

              {/* Chart visualization */}
              <div className="rounded-xl border border-white/5 bg-slate-900/40 p-4">
                <p className="text-xs font-semibold uppercase text-slate-500 mb-3">
                  Score Comparison ({['classification', 'binary_classification'].includes(problemType) ? 'Accuracy' : 'R2 Score'})
                </p>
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

              {/* Summary table */}
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full text-left text-xs text-slate-300 border-collapse">
                  <thead className="bg-slate-950/80 border-b border-white/10 text-white font-semibold">
                    <tr>
                      <th className="p-3">Model</th>
                      <th className="p-3">Primary Metrics</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {trainingResult.results.map(res => (
                      <tr key={res.model_name} className="hover:bg-white/5">
                        <td className="p-3 font-semibold text-white flex items-center gap-1.5">
                          {res.model_name}
                          {res.model_name === trainingResult.best_model_name && (
                            <span className="rounded bg-yellow-500/10 text-yellow-300 border border-yellow-500/20 px-1 text-[9px] font-bold">Best</span>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(res.metrics).slice(0, 3).map(([k, v]) => (
                              <span key={k} className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400 font-mono">
                                {k}: {v.toFixed(4)}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="p-3">
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Success
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap gap-3 justify-end">
                <button
                  onClick={() => navigate('/experiments')}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition-all cursor-pointer"
                >
                  View Experiments History
                </button>
                
                <button
                  onClick={() => navigate('/predict')}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-4 py-2.5 text-xs font-semibold text-white transition-all hover:scale-[1.02] cursor-pointer"
                >
                  Go to Predict
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Train;
