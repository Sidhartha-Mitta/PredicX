import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function getPrimaryMetric(problemType, metricValues) {
  if (problemType === 'classification') return metricValues.f1 ?? metricValues.accuracy ?? 0;
  return metricValues.r2 ?? 0;
}

function Charts({ trainResult }) {
  if (!trainResult) return null;

  const metricChartData = (trainResult.metrics || []).map((item) => ({
    model: item.model_name,
    score: getPrimaryMetric(trainResult.problem_type, item.metric_values || {}),
  }));

  const featureImportance = trainResult.visualizations?.feature_importance || [];
  const topFeatures = [...featureImportance]
    .sort((a, b) => (b.importance || 0) - (a.importance || 0))
    .slice(0, 12);

  const roc = trainResult.visualizations?.roc_curve;
  const rocData = roc?.fpr?.map((fpr, idx) => ({ fpr, tpr: roc.tpr[idx] })) || [];

  const cm = trainResult.visualizations?.confusion_matrix;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
        <p className="mb-3 text-sm uppercase tracking-[0.18em] text-slate-400">Model Comparison</p>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={metricChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="model" stroke="#94a3b8" />
              <YAxis stroke="#94a3b8" />
              <Tooltip />
              <Legend />
              <Bar dataKey="score" fill="#22d3ee" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {topFeatures.length ? (
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
          <p className="mb-3 text-sm uppercase tracking-[0.18em] text-slate-400">Feature Importance</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topFeatures}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis dataKey="feature" stroke="#94a3b8" hide />
                <YAxis stroke="#94a3b8" />
                <Tooltip />
                <Bar dataKey="importance" fill="#38bdf8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : null}

      {cm ? (
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
          <p className="mb-3 text-sm uppercase tracking-[0.18em] text-slate-400">Confusion Matrix</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="px-3 py-2 text-left text-slate-400">Actual \ Predicted</th>
                  {cm.labels.map((label) => (
                    <th key={label} className="px-3 py-2 text-left text-slate-300">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cm.matrix.map((row, rowIdx) => (
                  <tr key={cm.labels[rowIdx]} className="border-t border-white/10">
                    <td className="px-3 py-2 text-slate-300">{cm.labels[rowIdx]}</td>
                    {row.map((val, idx) => (
                      <td key={idx} className="px-3 py-2 text-white">{val}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {rocData.length ? (
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
          <p className="mb-3 text-sm uppercase tracking-[0.18em] text-slate-400">ROC Curve</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rocData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis dataKey="fpr" stroke="#94a3b8" />
                <YAxis dataKey="tpr" stroke="#94a3b8" />
                <Tooltip />
                <Line type="monotone" dataKey="tpr" stroke="#67e8f9" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-sm text-slate-300">AUC: {Number(roc.auc || 0).toFixed(4)}</p>
        </div>
      ) : null}
    </div>
  );
}

export default Charts;
