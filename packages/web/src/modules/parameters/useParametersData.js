import { useEffect, useRef, useState } from 'react';
import { api, createLatestRequest, createLifetimeGuard, parameterError } from '../../api.js';
import { useErrorState } from '../../components/DialogProvider.jsx';

export default function useParametersData(contractId) {
  const [rateResult, setRateResult] = useState(null);
  const [holidays, setHolidays] = useState(null);
  const [error, setError] = useErrorState();

  const lifetime = useRef(null);
  if (!lifetime.current) lifetime.current = createLifetimeGuard();
  useEffect(() => {
    lifetime.current.activate();
    return () => lifetime.current.deactivate();
  }, []);

  const latestReload = useRef(null);
  const currentContract = useRef(contractId);
  currentContract.current = contractId;
  if (!latestReload.current) latestReload.current = createLatestRequest();

  // Holiday lists come from two readers: full reloads and post-mutation verifications. Every read
  // takes a ticket when it is issued and only the newest issued read may apply, so a reload started
  // before a holiday mutation can never overwrite the list verified afterwards. Verification reads
  // are serialized so each one is issued after the mutation it confirms has settled, and failures
  // stay silent so the caller fails closed instead of assuming the write did not commit.
  const holidayReadTicket = useRef(0);
  const holidayChain = useRef(Promise.resolve());
  const readHolidays = () => {
    const ticket = ++holidayReadTicket.current;
    return api.holidays()
      .then(list => {
        if (ticket !== holidayReadTicket.current) return false;
        lifetime.current.run(() => setHolidays(list));
        return true;
      })
      .catch(() => false);
  };
  const refreshHolidays = () => {
    const verified = holidayChain.current.then(readHolidays);
    holidayChain.current = verified.then(() => undefined, () => undefined);
    return verified;
  };

  const reload = () => {
    const target = currentContract.current;
    setError('');
    setRateResult(null);
    const holidayTicket = ++holidayReadTicket.current;
    return latestReload.current(
      Promise.all([target ? api.rates(target) : Promise.resolve([]), api.holidays()]),
      ([rateList, holidayList]) => {
        setRateResult({ contractId: target, items: rateList });
        if (holidayTicket === holidayReadTicket.current) setHolidays(holidayList);
      },
      problem => setError(parameterError(problem))
    );
  };
  useEffect(() => {
    reload();
    return () => latestReload.current.invalidate();
  }, [contractId]);

  return {
    rates: rateResult?.contractId === contractId ? rateResult.items : null,
    holidays,
    error,
    setError,
    reload,
    refreshHolidays,
    lifetime
  };
}
