export function Loading({ label = 'Carregando…' }) {
  return <p role="status" className="rounded-lg border border-line px-4 py-6 text-center text-sm text-muted">{label}</p>;
}
export function Empty({ children }) {
  return <p className="rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">{children}</p>;
}

export default Empty;
