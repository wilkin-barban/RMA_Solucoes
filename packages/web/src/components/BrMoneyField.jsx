import { useLayoutEffect, useRef } from 'react';
import { mergedCostEdit } from '../format.js';

/** The one money field of the panel (pieza 3): every amount the operator types — the invoice
 * total, the payment, a part's cost, the monthly fee, the retainer — is this input, so the
 * editing behaviour cannot drift between forms. It owns the caret the reformatting used to
 * lose: each edit is settled by mergedCostEdit and, when the new reading moves the text, the
 * caret is restored over the same digits once it renders. The caller keeps the amount as the
 * text this field reports and settles it on blur exactly as it always did. */
export default function BrMoneyField({ value, onChange, onBlur, ...inputProps }) {
  const inputRef = useRef(null);
  const pendingCaret = useRef(null);
  useLayoutEffect(() => {
    if (pendingCaret.current === null || !inputRef.current) return;
    const caret = pendingCaret.current;
    pendingCaret.current = null;
    if (inputRef.current.selectionStart !== caret) inputRef.current.setSelectionRange(caret, caret);
  });
  const change = event => {
    const input = event.currentTarget;
    const { text, caret } = mergedCostEdit(input.value, {
      inputType: event.nativeEvent?.inputType,
      previous: value,
      caret: input.selectionStart,
      inserted: event.nativeEvent?.inputType === 'insertText' && input.selectionStart > 0 ? input.value[input.selectionStart - 1] : null
    });
    pendingCaret.current = caret;
    onChange(text);
  };
  const blur = event => {
    pendingCaret.current = null;
    onBlur?.(event);
  };
  return <input {...inputProps} ref={inputRef} type="text" inputMode="decimal" autoComplete="off" value={value} onChange={change} onBlur={blur} />;
}
