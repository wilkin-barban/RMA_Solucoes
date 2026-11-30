import test from 'node:test';
import assert from 'node:assert/strict';
import { generateTotpSecret, totpCode, verifyTotp } from '../src/services/totp.js';

test('TOTP generates and verifies RFC 6238 codes with a bounded clock window', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(totpCode(secret, { timestamp: 59_000 }), '287082');
  assert.equal(totpCode(secret, { timestamp: 1_111_111_109_000 }), '081804');
  assert.equal(verifyTotp(secret, '287082', { timestamp: 59_000 }), true);
  assert.equal(verifyTotp(secret, '000000', { timestamp: 59_000 }), false);
  assert.equal(verifyTotp(secret, '287082', { timestamp: 59_000 + 60_000 }), false);
  const generated = generateTotpSecret();
  assert.match(generated, /^[A-Z2-7]{32}$/);
  assert.equal(verifyTotp(generated, totpCode(generated)), true);
});
