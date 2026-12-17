import { useRef, useState } from 'react';

/** O padrão único de guardado do painel (auditoria final 17/12/2026).
 *
 * Vários guardados não respondiam ao primeiro clique: sem indicador, sem
 * mensagem de sucesso e com guardas que dependiam de um estado que o React
 * ainda não tinha pintado, por isso o segundo clique podia duplicar e o
 * operador não sabia se tinha gravado. Aqui a trava é síncrona (um ref, antes
 * de qualquer await), o botão mostra spinner e o que está a fazer, e o
 * resultado é UM painel em linha — sucesso ou o erro acionável — nunca os
 * dois nem uma cópia empilhada. */
export function useSaveAction() {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  /** Corre `action` uma só vez. Devolve false se já havia um guardado em curso.
   * `action` pode devolver a mensagem de sucesso; um erro lançado vira o
   * painel de erro com o texto de `describe`. */
  const run = async (action, describe) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const message = await action();
      if (message) setFeedback({ kind: 'success', message });
      return true;
    } catch (problem) {
      setFeedback({ kind: 'danger', message: describe ? describe(problem) : 'Não foi possível concluir a operação. Verifique os dados e tente novamente.' });
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return { busy, feedback, setFeedback, run, inFlight };
}

export function Spinner() {
  return <span className="save-spinner" aria-hidden="true" />;
}

/** O rótulo de um botão que está a trabalhar: spinner mais o que está a fazer. */
export function BusyLabel({ busy, busyText, children }) {
  return busy ? <><Spinner />{busyText}</> : children;
}

/** O único painel do resultado: sucesso em `status`, erro em `alert`. */
export function SaveFeedback({ feedback, className = 'mt-3' }) {
  if (!feedback?.message) return null;
  return <p className={`${className} inline-message inline-message--${feedback.kind === 'danger' ? 'danger' : 'success'}`}
    role={feedback.kind === 'danger' ? 'alert' : 'status'}>{feedback.message}</p>;
}
