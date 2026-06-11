import { useOutletContext } from 'react-router-dom';
import Charts from '../components/Charts';
import MetricsTable from '../components/MetricsTable';

function Results() {
  const { session } = useOutletContext();
  const result = session.trainResult;

  if (!result) {
    return <p className="text-slate-300">No training results yet. Train models first.</p>;
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-white">Results</h1>
        <p className="mt-2 text-slate-300">Detailed metrics and evaluation visualizations.</p>
      </div>

      <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-lg bg-white/5 p-3 text-sm text-slate-300">Best Model: {result.best_model}</div>
          <div className="rounded-lg bg-white/5 p-3 text-sm text-slate-300">Model ID: {result.model_id}</div>
          <div className="rounded-lg bg-white/5 p-3 text-sm text-slate-300">Problem Type: {result.problem_type}</div>
        </div>
      </div>

      <MetricsTable metrics={result.metrics} bestModel={result.best_model} />
      <Charts trainResult={result} />
    </section>
  );
}

export default Results;
