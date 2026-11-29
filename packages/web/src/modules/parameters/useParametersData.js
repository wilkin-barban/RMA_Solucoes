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

  const reload = () => {
    const target = currentContract.current;
    setError('');
    setRateResult(null);
    return latestReload.current(
      Promise.all([target ? api.rates(target) : Promise.resolve([]), api.holidays()]),
      ([rateList, holidayList]) => {
        setRateResult({ contractId: target, items: rateList });
        setHolidays(holidayList);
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
    lifetime
  };
}
