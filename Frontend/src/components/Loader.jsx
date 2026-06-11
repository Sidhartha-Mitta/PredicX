function Loader({ label = 'Processing...' }) {
  return (
    <div className="flex items-center justify-center gap-3 rounded-xl border border-white/10 bg-slate-900/70 p-4 text-slate-100">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-300/30 border-t-cyan-300" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

export default Loader;
