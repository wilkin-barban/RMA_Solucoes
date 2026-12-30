export const fieldAttrs = (error, field, alertId) => error?.field === field ? { 'aria-invalid': true, 'aria-describedby': alertId } : {};
export const fieldError = (error, field, id) => error && error.field === field
  ? <span id={id} role="alert" className="mt-1 inline-message inline-message--danger">{error.message}</span>
  : null;
