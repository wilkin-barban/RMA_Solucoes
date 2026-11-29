export function Loading({ label = 'Carregando…' }) {
  return <p role="status" className="rounded-lg border border-[#274755] px-4 py-6 text-center text-sm text-[#9FB3BF]">{label}</p>;
}
export function Empty({ children }) {
  return <p className="rounded-lg border border-dashed border-[#2B4B59] px-4 py-8 text-center text-sm text-[#9FB3BF]">{children}</p>;
}

export default Empty;
