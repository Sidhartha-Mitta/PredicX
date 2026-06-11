import { useEffect, useState, useRef } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import { 
  listDatasets, 
  getDataset, 
  uploadDataset, 
  githubDataset, 
  deleteDataset 
} from '../services/api';
import { 
  Trash2, 
  UploadCloud, 
  GitFork, 
  Database, 
  ArrowLeft, 
  Table, 
  Calendar, 
  Plus, 
  FileText, 
  Binary, 
  Sparkles, 
  Loader2, 
  AlertCircle 
} from 'lucide-react';

function Datasets() {
  const { session, setSession, notify } = useOutletContext();
  const navigate = useNavigate();

  const [datasetsList, setDatasetsList] = useState([]);
  const [selectedDataset, setSelectedDataset] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  
  // Ingestion states
  const [activeTab, setActiveTab] = useState('upload'); // 'upload' or 'github'
  const [uploadProgress, setUploadProgress] = useState(null); // null, 'uploading', 'analyzing'
  const [githubUrl, setGithubUrl] = useState('');
  const [submittingGithub, setSubmittingGithub] = useState(false);
  
  const fileInputRef = useRef(null);

  // Fetch all user datasets
  const fetchList = async (selectId = null) => {
    try {
      const list = await listDatasets();
      setDatasetsList(list);
      
      // Auto-select the first one or a specific one if provided
      if (selectId) {
        handleSelectDataset(selectId);
      } else if (list.length > 0 && !selectedDataset) {
        handleSelectDataset(list[0].id);
      }
    } catch (err) {
      console.error(err);
      notify('Failed to retrieve datasets', 'error');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    fetchList();
  }, []);

  const handleSelectDataset = async (id) => {
    setLoadingDetails(true);
    try {
      const details = await getDataset(id);
      setSelectedDataset(details);
      
      // Update global session with the currently active dataset
      setSession(prev => {
        const isSame = prev.dataset_id === details.dataset_id;
        return {
          ...prev,
          selectedDataset: details,
          dataset_id: details.dataset_id,
          pipeline_id: isSame ? prev.pipeline_id : null,
          targetColumn: isSame ? prev.targetColumn : '',
          problemType: isSame ? prev.problemType : '',
          trainResult: isSame ? prev.trainResult : null
        };
      });
    } catch (err) {
      console.error(err);
      notify('Failed to load dataset details', 'error');
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleDeleteDataset = async (e, id) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this dataset? This will permanently erase the file and all associated experiments.')) {
      return;
    }
    
    try {
      await deleteDataset(id);
      notify('Dataset deleted successfully');
      
      // Update state
      if (selectedDataset?.dataset_id === id) {
        setSelectedDataset(null);
        setSession(prev => ({
          ...prev,
          selectedDataset: null,
          dataset_id: null,
          pipeline_id: null,
          targetColumn: '',
          problemType: '',
          trainResult: null
        }));
      }
      
      fetchList();
    } catch (err) {
      console.error(err);
      notify('Failed to delete dataset', 'error');
    }
  };

  // Drag and Drop Upload logic
  const onDragOver = (e) => {
    e.preventDefault();
  };

  const onDrop = async (e) => {
    e.preventDefault();
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFileUpload(files[0]);
    }
  };

  const handleFileChange = (e) => {
    const files = e.target.files;
    if (files.length > 0) {
      handleFileUpload(files[0]);
    }
  };

  const handleFileUpload = async (file) => {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      notify('Only CSV datasets are supported', 'error');
      return;
    }

    setUploadProgress('uploading');
    try {
      const details = await uploadDataset(file);
      notify('Dataset uploaded and analyzed successfully!');
      
      // Select the newly uploaded dataset
      setSelectedDataset(details);
      setSession(prev => ({
        ...prev,
        selectedDataset: details,
        dataset_id: details.dataset_id,
        pipeline_id: null,
        targetColumn: '',
        problemType: '',
        trainResult: null
      }));
      
      fetchList(details.dataset_id);
    } catch (err) {
      console.error(err);
      notify(err.response?.data?.detail || 'Failed to ingest file', 'error');
    } finally {
      setUploadProgress(null);
    }
  };

  // GitHub URL Fetch logic
  const handleGithubSubmit = async (e) => {
    e.preventDefault();
    if (!githubUrl || !githubUrl.trim().startsWith('http')) {
      notify('Please enter a valid GitHub URL', 'error');
      return;
    }

    setSubmittingGithub(true);
    try {
      const details = await githubDataset(githubUrl.trim());
      notify('GitHub dataset ingested and analyzed!');
      setGithubUrl('');
      
      // Select the new dataset
      setSelectedDataset(details);
      setSession(prev => ({
        ...prev,
        selectedDataset: details,
        dataset_id: details.dataset_id,
        pipeline_id: null,
        targetColumn: '',
        problemType: '',
        trainResult: null
      }));
      
      fetchList(details.dataset_id);
    } catch (err) {
      console.error(err);
      notify(err.response?.data?.detail || 'Failed to fetch from GitHub', 'error');
    } finally {
      setSubmittingGithub(false);
    }
  };

  // Helper to get raw github preview URL
  const getRawPreviewUrl = (url) => {
    if (!url) return '';
    if (url.includes('github.com') && url.includes('/blob/')) {
      return url.replace('github.com', 'raw.githubusercontent.com').replace('/blob/', '/');
    }
    return url;
  };

  // Count types for type summary badges
  const getTypeSummary = () => {
    if (!selectedDataset?.columns) return {};
    const summary = {};
    Object.values(selectedDataset.columns).forEach(type => {
      summary[type] = (summary[type] || 0) + 1;
    });
    return summary;
  };

  const typeSummary = getTypeSummary();

  return (
    <div className="flex flex-col lg:flex-row gap-6 min-h-[82vh] overflow-hidden">
      
      {/* Sidebar: Dataset List */}
      <div className="w-full lg:w-80 flex-shrink-0 flex flex-col rounded-2xl border border-white/10 bg-slate-950/40 p-4 backdrop-blur-xl">
        <div className="flex items-center justify-between mb-4 pb-2 border-b border-white/5">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Database className="h-4 w-4 text-cyan-400" />
            Your Datasets
          </h2>
          <button
            onClick={() => {
              setSelectedDataset(null);
              setSession(prev => ({ 
                ...prev, 
                selectedDataset: null, 
                dataset_id: null,
                pipeline_id: null,
                targetColumn: '',
                problemType: '',
                trainResult: null
              }));
            }}
            className="flex items-center justify-center p-1.5 rounded-lg bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 transition-all cursor-pointer"
            title="Ingest New Dataset"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {loadingList ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
            <p className="text-xs text-slate-500">Loading datasets...</p>
          </div>
        ) : datasetsList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <Database className="h-8 w-8 text-slate-600 mb-2" />
            <p className="text-sm text-slate-400 font-medium">No Datasets Ingested</p>
            <p className="text-xs text-slate-500 mt-1">Upload a CSV or fetch via GitHub link to start</p>
          </div>
        ) : (
          <div className="space-y-2 overflow-y-auto max-h-[70vh] pr-1 no-scrollbar">
            {datasetsList.map((item) => (
              <div
                key={item.id}
                onClick={() => handleSelectDataset(item.id)}
                className={`group flex items-center justify-between rounded-xl p-3 border transition-all cursor-pointer ${
                  selectedDataset?.dataset_id === item.id
                    ? 'bg-cyan-500/15 border-cyan-400/35 ring-1 ring-cyan-500/25'
                    : 'bg-white/5 border-white/5 hover:bg-white/10'
                }`}
              >
                <div className="overflow-hidden pr-2">
                  <p className="text-sm font-semibold text-white truncate">{item.name}</p>
                  <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
                    <span className={`inline-block w-1.5 h-1.5 rounded-full ${
                      item.source === 'github' ? 'bg-indigo-400' : 'bg-cyan-400'
                    }`} />
                    {item.row_count} rows • {item.column_count} cols
                  </p>
                </div>
                <button
                  onClick={(e) => handleDeleteDataset(e, item.id)}
                  className="p-1 rounded-lg text-slate-500 hover:bg-rose-500/10 hover:text-rose-400 transition-all cursor-pointer opacity-0 group-hover:opacity-100 focus:opacity-100"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {selectedDataset ? (
          /* State B: Dataset selected details */
          loadingDetails ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 bg-slate-900/10 rounded-2xl border border-white/5">
              <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
              <p className="text-sm text-slate-400">Loading dataset details...</p>
            </div>
          ) : (
            <div className="space-y-6 animate-fade-in overflow-y-auto max-h-[82vh] pr-1">
              {/* Dataset Header */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => {
                      setSelectedDataset(null);
                      setSession(prev => ({ 
                        ...prev, 
                        selectedDataset: null, 
                        dataset_id: null,
                        pipeline_id: null,
                        targetColumn: '',
                        problemType: '',
                        trainResult: null
                      }));
                    }}
                    className="p-2 rounded-xl bg-white/5 text-slate-400 hover:text-white border border-white/5 transition-all cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div>
                    <h1 className="text-2xl font-bold text-white tracking-tight">{selectedDataset.name}</h1>
                    <p className="text-xs text-slate-400 mt-1 flex items-center gap-2">
                      Source: 
                      <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${
                        selectedDataset.source === 'github' 
                          ? 'bg-indigo-500/10 text-indigo-300 ring-1 ring-indigo-500/20'
                          : 'bg-cyan-500/10 text-cyan-300 ring-1 ring-cyan-500/20'
                      }`}>
                        {selectedDataset.source}
                      </span>
                      • Created: {new Date(selectedDataset.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => navigate('/preprocess')}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 px-5 py-2.5 text-sm font-semibold text-white transition-all hover:scale-[1.02] hover:shadow-[0_0_20px_rgba(34,211,238,0.25)] cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 animate-pulse" />
                  Configure Preprocessing Pipeline
                </button>
              </div>

              {/* Stats Card */}
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                <div className="rounded-2xl border border-white/5 bg-slate-900/40 p-4">
                  <p className="text-xs text-slate-400 uppercase font-semibold">Row Count</p>
                  <p className="mt-1 text-2xl font-bold text-white">{selectedDataset.row_count.toLocaleString()}</p>
                </div>
                <div className="rounded-2xl border border-white/5 bg-slate-900/40 p-4">
                  <p className="text-xs text-slate-400 uppercase font-semibold">Column Count</p>
                  <p className="mt-1 text-2xl font-bold text-white">{selectedDataset.column_count}</p>
                </div>
                <div className="rounded-2xl border border-white/5 bg-slate-900/40 p-4 col-span-2">
                  <p className="text-xs text-slate-400 uppercase font-semibold">Local Storage Reference</p>
                  <p className="mt-1 text-xs text-slate-400 font-mono truncate">{selectedDataset.github_url || 'storage/users/{user_id}/datasets/'}</p>
                </div>
              </div>

              {/* Column Type Summary Badges */}
              <div className="rounded-2xl border border-white/5 bg-slate-900/20 p-5">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-3">Column Type Distribution</h3>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(typeSummary).map(([type, count]) => (
                    <span 
                      key={type} 
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-semibold ${
                        type === 'numeric' ? 'bg-cyan-500/10 text-cyan-300 ring-1 ring-cyan-500/20' :
                        type === 'categorical' ? 'bg-purple-500/10 text-purple-300 ring-1 ring-purple-500/20' :
                        type === 'high_cardinality' ? 'bg-amber-500/10 text-amber-300 ring-1 ring-amber-500/20' :
                        type === 'datetime' ? 'bg-indigo-500/10 text-indigo-300 ring-1 ring-indigo-500/20' :
                        type === 'text' ? 'bg-pink-500/10 text-pink-300 ring-1 ring-pink-500/20' :
                        'bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/20'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      {count} {type.replace('_', ' ')}
                    </span>
                  ))}
                </div>
              </div>

              {/* Data Preview */}
              <div className="rounded-2xl border border-white/5 bg-slate-900/30 p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Table className="h-4 w-4 text-cyan-400" />
                    Data Preview (First 10 rows)
                  </h3>
                  <span className="text-xs text-slate-500">Scroll horizontally to view all columns</span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-white/10 max-h-[350px]">
                  <table className="w-full text-left text-xs text-slate-300 border-collapse">
                    <thead className="bg-slate-950/80 sticky top-0 border-b border-white/10">
                      <tr>
                        {selectedDataset.preview.length > 0 && Object.keys(selectedDataset.preview[0]).map((header) => (
                          <th key={header} className="p-3 font-semibold text-white border-r border-white/5">
                            <p className="font-semibold">{header}</p>
                            <p className="text-[10px] text-cyan-400 font-normal">{selectedDataset.columns[header]}</p>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {selectedDataset.preview.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-white/5 transition-all">
                          {Object.values(row).map((val, cIdx) => (
                            <td key={cIdx} className="p-3 border-r border-white/5 font-mono truncate max-w-[160px]">
                              {val === null || val === undefined ? (
                                <span className="text-slate-600">null</span>
                              ) : typeof val === 'object' ? (
                                JSON.stringify(val)
                              ) : (
                                String(val)
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Column-by-Column Stats Table */}
              <div className="rounded-2xl border border-white/5 bg-slate-900/30 p-5">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Column Analysis & Profiling</h3>
                <div className="overflow-x-auto rounded-xl border border-white/10">
                  <table className="w-full text-left text-xs text-slate-300 border-collapse">
                    <thead className="bg-slate-950/80 border-b border-white/10">
                      <tr className="text-white">
                        <th className="p-3">Column Name</th>
                        <th className="p-3">Detected Type</th>
                        <th className="p-3">Null % (Count)</th>
                        <th className="p-3">Unique Card.</th>
                        <th className="p-3">Profiling Summary / Range</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {Object.entries(selectedDataset.stats).map(([colName, colStat]) => (
                        <tr key={colName} className="hover:bg-white/5 transition-all">
                          <td className="p-3 font-semibold text-white">{colName}</td>
                          <td className="p-3">
                            <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] uppercase font-bold ${
                              colStat.type === 'numeric' ? 'bg-cyan-500/10 text-cyan-300' :
                              colStat.type === 'categorical' ? 'bg-purple-500/10 text-purple-300' :
                              colStat.type === 'high_cardinality' ? 'bg-amber-500/10 text-amber-300' :
                              colStat.type === 'datetime' ? 'bg-indigo-500/10 text-indigo-300' :
                              colStat.type === 'text' ? 'bg-pink-500/10 text-pink-300' :
                              'bg-emerald-500/10 text-emerald-300'
                            }`}>
                              {colStat.type.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="p-3 font-mono">
                            {colStat.null_pct.toFixed(1)}% <span className="text-slate-500">({colStat.null_count})</span>
                          </td>
                          <td className="p-3 font-mono">{colStat.unique_count.toLocaleString()}</td>
                          <td className="p-3">
                            {colStat.type === 'numeric' && (
                              <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[10px] text-slate-400">
                                <div>Mean: <span className="text-white">{colStat.mean.toFixed(2)}</span></div>
                                <div>Std: <span className="text-white">{colStat.std.toFixed(2)}</span></div>
                                <div>Min: <span className="text-white">{colStat.min.toFixed(2)}</span></div>
                                <div>Max: <span className="text-white">{colStat.max.toFixed(2)}</span></div>
                              </div>
                            )}
                            {colStat.type === 'datetime' && (
                              <div className="font-mono text-[10px] text-slate-400">
                                <div>Range: <span className="text-white">{colStat.min_date}</span> to <span className="text-white">{colStat.max_date}</span></div>
                              </div>
                            )}
                            {colStat.type === 'text' && (
                              <div className="font-mono text-[10px] text-slate-400">
                                <div>Avg Word Length: <span className="text-white">{colStat.avg_length.toFixed(1)} chars</span></div>
                              </div>
                            )}
                            {(colStat.type === 'categorical' || colStat.type === 'boolean' || colStat.type === 'high_cardinality') && colStat.top_values && (
                              <div className="flex flex-wrap gap-1">
                                {Object.entries(colStat.top_values).map(([val, count]) => (
                                  <span key={val} className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400 font-mono">
                                    "{val}": {count}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )
        ) : (
          /* State A: Ingest new dataset selection */
          <div className="space-y-6 animate-fade-in">
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Dataset Ingestion</h1>
              <p className="mt-2 text-slate-400">Add a new dataset from local storage or GitHub to index in your workspace.</p>
            </div>

            {/* Ingestion Type Tabs */}
            <div className="flex border-b border-white/10">
              <button
                onClick={() => setActiveTab('upload')}
                className={`py-3 px-6 text-sm font-semibold tracking-wide border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
                  activeTab === 'upload'
                    ? 'border-cyan-400 text-cyan-400 bg-cyan-400/5'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <UploadCloud className="h-4 w-4" />
                Upload CSV File
              </button>
              <button
                onClick={() => setActiveTab('github')}
                className={`py-3 px-6 text-sm font-semibold tracking-wide border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
                  activeTab === 'github'
                    ? 'border-cyan-400 text-cyan-400 bg-cyan-400/5'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <GitFork className="h-4 w-4" />
                Fetch from GitHub URL
              </button>
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-900/40 p-8 backdrop-blur-xl">
              {activeTab === 'upload' ? (
                /* Upload Panel */
                <div className="space-y-6">
                  {uploadProgress === 'uploading' || uploadProgress === 'analyzing' ? (
                    <div className="flex flex-col items-center justify-center py-16 gap-4">
                      <Loader2 className="h-10 w-10 animate-spin text-cyan-400" />
                      <div className="text-center">
                        <p className="text-sm font-semibold text-white">
                          {uploadProgress === 'uploading' ? 'Uploading CSV Dataset...' : 'Analyzing & Profiling Columns...'}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">This may take a moment depending on dataset size</p>
                      </div>
                    </div>
                  ) : (
                    <div
                      onDragOver={onDragOver}
                      onDrop={onDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className="group flex flex-col items-center justify-center border-2 border-dashed border-white/15 hover:border-cyan-400/50 rounded-2xl p-16 text-center transition-all bg-white/5 hover:bg-cyan-500/5 cursor-pointer"
                    >
                      <div className="mb-4 rounded-xl bg-cyan-400/10 p-3 text-cyan-300 ring-1 ring-cyan-300/20 group-hover:scale-105 transition-all">
                        <UploadCloud className="h-8 w-8" />
                      </div>
                      <p className="text-sm font-semibold text-white">Drag and drop your CSV file here</p>
                      <p className="text-xs text-slate-500 mt-2">or click to browse local files</p>
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileChange}
                        accept=".csv"
                        className="hidden"
                      />
                    </div>
                  )}
                </div>
              ) : (
                /* GitHub Ingest Panel */
                <form onSubmit={handleGithubSubmit} className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      GitHub CSV File URL
                    </label>
                    <div className="relative">
                      <input
                        type="url"
                        required
                        value={githubUrl}
                        onChange={(e) => setGithubUrl(e.target.value)}
                        placeholder="https://github.com/user/repo/blob/main/data/dataset.csv"
                        className="w-full rounded-xl border border-white/10 bg-white/5 py-3 pl-4 pr-12 text-sm text-white placeholder-slate-500 outline-none transition-all focus:border-cyan-400/50 focus:bg-white/10 focus:ring-1 focus:ring-cyan-400/30"
                      />
                      <span className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-500">
                        <GitFork className="h-5 w-5" />
                      </span>
                    </div>
                    {githubUrl && (
                      <div className="rounded-lg bg-white/5 border border-white/5 p-3.5 space-y-1.5 text-xs">
                        <p className="text-slate-400 uppercase font-semibold text-[10px]">Ingestion Link Preview</p>
                        <p className="text-slate-300 break-all font-mono">
                          Target raw link: {getRawPreviewUrl(githubUrl)}
                        </p>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submittingGithub}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 py-3 text-sm font-semibold text-white transition-all hover:scale-[1.02] hover:shadow-[0_0_20px_rgba(34,211,238,0.25)] disabled:opacity-50 cursor-pointer"
                  >
                    {submittingGithub ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        Fetching & Profiling...
                      </>
                    ) : (
                      <>
                        Fetch and Ingest
                        <ArrowLeft className="h-4 w-4 rotate-180" />
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>

    </div>
  );
}

export default Datasets;
