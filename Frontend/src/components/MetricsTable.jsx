function formatValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value.toFixed(4) : String(value);
  return String(value);
}

function MetricsTable({ metrics = [], bestModel = '' }) {
  if (!metrics.length) {
    return <p className="text-sm text-slate-300">No metrics available.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/50">
      <table className="min-w-full text-sm text-slate-200">
        <thead className="bg-white/5 text-left text-xs uppercase tracking-[0.18em] text-slate-400">
          <tr>
            <th className="px-4 py-3">Model</th>
            <th className="px-4 py-3">Metrics</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((item) => {
            const isBest = item.model_name === bestModel;
            const entries = Object.entries(item.metric_values || {}).filter(
              ([key, val]) => key !== 'confusion_matrix' && key !== 'roc_curve' && typeof val !== 'object'
            );

            return (
              <tr key={item.model_id} className={isBest ? 'bg-cyan-400/10' : 'border-t border-white/5'}>
                <td className="px-4 py-3 font-medium">
                  {item.model_name}
                  {isBest ? <span className="ml-2 rounded bg-cyan-400/20 px-2 py-1 text-xs text-cyan-200">Best</span> : null}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    {entries.map(([key, val]) => (
                      <span key={key} className="rounded-md bg-white/10 px-2 py-1 text-xs">
                        {key}: {formatValue(val)}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default MetricsTable;
