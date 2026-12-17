/** The one message a blocked PDF tab leaves behind (auditoria 17/12, H2): what happened, the
 * download of the PDF that was already generated, and a retry that asks for a tab again from a
 * fresh click. The panel never stays silent and never stacks a second copy of the outcome. */
export default function PdfBlockedMessage({ fallback, onRetry }) {
  if (!fallback) return null;
  return <div className="mt-3 inline-message inline-message--warn" role="status">
    <p>O navegador bloqueou a nova guia do PDF. O documento já foi gerado: baixe o PDF ou tente abrir novamente.</p>
    <div className="mt-2 flex flex-wrap gap-2">
      <a data-support-explain="closing-pdf" className="btn" href={fallback.url} download={fallback.filename}>Baixar PDF</a>
      <button data-support-explain="global-retry" className="btn" type="button" onClick={onRetry}>Tentar abrir novamente</button>
    </div>
  </div>;
}
