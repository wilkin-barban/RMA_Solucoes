export const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar date (YYYY-MM-DD) in the business timezone, regardless of the host UTC clock. */
export function businessDate(now = new Date()) {
  return dateFormatter.format(now);
}
