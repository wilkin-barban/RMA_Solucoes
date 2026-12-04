/**
 * Two columns on wide screens and one stacked column on narrow ones: the client list is the
 * master, everything that belongs to the selected contract is the detail beside it.
 */
export default function MasterDetail({ master, detail }) {
  return (
    <div className="parameters-master-detail grid items-start gap-4 xl:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
      <div className="parameters-master" aria-label="Clientes">{master}</div>
      <div className="min-w-0 space-y-4">{detail}</div>
    </div>
  );
}
