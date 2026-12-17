import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { attendanceTypeSchema, billingModeSchema, healthResponseSchema, rateScheduleSchema, visitCalculationSchema, visitResultSchema, closingTermsSchema, clientSchema, contractSchema, equipmentSchema, holidaySchema, monthlyClosingSchema, serviceEntrySchema, effectiveRateScheduleSchema, materialSchema, attachmentSchema, closingPaymentSchema, closingPaymentInputSchema, closingPaymentResultSchema } from '../dist/index.js';

const jsonSchema = schema => {
  const { $schema, ...body } = z.toJSONSchema(schema);
  return body;
};
const document = {
  openapi: '3.1.0',
  info: { title: 'RMA API', version: '1.0.0' },
  paths: {
    '/api/health': { get: { operationId: 'getHealth', responses: { 200: { description: 'Database is available', content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthResponse' } } } } } } },
    '/api/clients/cnpj-check': {
      post: {
        operationId: 'checkClientCnpj',
        summary: 'Check whether a CNPJ can be assigned to a new client without writing data',
        description: 'An active or recoverable trashed client reserves its normalized CNPJ. The create and edit routes check again at write time.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['cnpj'], additionalProperties: false, properties: { cnpj: { type: 'string', description: 'Valid CNPJ (12 alphanumeric positions plus 2 numeric check digits), with or without punctuation' } } } } } },
        responses: {
          204: { description: 'CNPJ is available at the time of the check' },
          400: { description: 'invalid_request: invalid CNPJ' },
          401: { description: 'unauthorized' },
          409: { description: 'cnpj_already_used: CNPJ belongs to an active or trashed client' }
        }
      }
    },
    '/api/holidays': {
      get: {
        operationId: 'listHolidays',
        summary: 'List the holiday calendar ordered by date',
        responses: {
          200: { description: 'Holiday rows with their revision', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Holiday' } } } } },
          401: { description: 'unauthorized' }
        }
      },
      post: {
        operationId: 'registerHoliday',
        summary: 'Create a holiday or update name/scope of an existing date',
        description: 'Creation keeps the historical upsert behavior by date and never changes the enabled state. The write takes the next database-wide revision, so a date recreated after a delete starts above every revision ever issued and a stale client can never overwrite it.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['date', 'name', 'scope'], additionalProperties: false, properties: { date: { type: 'string', format: 'date' }, name: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' }, scope: { type: 'string', enum: ['national', 'state', 'municipal'] } } } } } },
        responses: {
          201: { description: 'Holiday stored with its new revision', content: { 'application/json': { schema: { $ref: '#/components/schemas/Holiday' } } } },
          400: { description: 'invalid_request: malformed date, name or scope' },
          401: { description: 'unauthorized' }
        }
      }
    },
    '/api/holidays/{date}': {
      parameters: [{ name: 'date', in: 'path', required: true, schema: { type: 'string', format: 'date' } }],
      put: {
        operationId: 'updateHoliday',
        summary: 'Change the name and scope of an existing holiday',
        description: 'The date is immutable and the enabled state is untouched. Send the revision you read: a stale revision, including one held for a deleted or reseeded date, is rejected with 409 holiday_version_conflict and nothing is written. Omitting the revision keeps the historical unconditional behavior for legacy callers.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name', 'scope'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' }, scope: { type: 'string', enum: ['national', 'state', 'municipal'] }, version: { type: 'integer', minimum: 0 } } } } } },
        responses: {
          200: { description: 'Holiday updated with its new revision', content: { 'application/json': { schema: { $ref: '#/components/schemas/Holiday' } } } },
          400: { description: 'invalid_request: malformed body' },
          401: { description: 'unauthorized' },
          404: { description: 'not_found: the date does not exist' },
          409: { description: 'holiday_version_conflict: the revision is stale and nothing was written' }
        }
      },
      patch: {
        operationId: 'setHolidayEnabled',
        summary: 'Activate or deactivate an existing holiday',
        description: 'Only the enabled flag changes; name, scope and date stay untouched. Send the revision you read: a stale revision is rejected with 409 holiday_version_conflict and nothing is written. A disabled holiday is not treated as a holiday when classifying visits.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['enabled'], properties: { enabled: { type: 'boolean' }, version: { type: 'integer', minimum: 0 } }, additionalProperties: false } } } },
        responses: {
          200: { description: 'Holiday with its new revision', content: { 'application/json': { schema: { $ref: '#/components/schemas/Holiday' } } } },
          400: { description: 'invalid_request: malformed body' },
          401: { description: 'unauthorized' },
          404: { description: 'not_found: the date does not exist' },
          409: { description: 'holiday_version_conflict: the revision is stale and nothing was written' }
        }
      },
      delete: {
        operationId: 'deleteHoliday',
        summary: 'Delete a holiday from the calendar',
        responses: {
          204: { description: 'Holiday deleted' },
          400: { description: 'invalid_request: malformed date' },
          401: { description: 'unauthorized' },
          404: { description: 'not_found: the date does not exist' }
        }
      }
    },
    '/api/closings/{id}/payment': { post: {
      operationId: 'registerClosingPayment',
      summary: 'Register the full manual PIX payment of a billed closing',
      description: 'Only a BILLED closing with a registered external invoice and a valid frozen snapshot can be paid. The external invoice total must not be below the frozen assessed total and the amount must equal the external invoice total, the payer CNPJ must be valid and match the client CNPJ, and the PIX reference must be unique across all recorded payments (references are trimmed and compared case-insensitively). When payment history exists previousPaymentId must match the latest appended history id; this includes LEGACY_PAID evidence (even with all payment fields null) and LEGACY_AMBIGUOUS data preserved from legacy closings, so a repaid legacy closing always requires an explicit confirmation. History order is a stable append sequence returned in array order, never derived from supplied dates. Mismatches are rejected; there is no override. The response is HTTP 200 with the PAID closing and its durable payment record. HTTP 409 errors are invalid_transition, invoice_required, invoice_below_calculated_total, invalid_closing_snapshot, client_cnpj_required, client_cnpj_invalid, payer_cnpj_mismatch, payment_amount_mismatch, repayment_confirmation_required or pix_reference_reused.',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ClosingPaymentInput' } } } },
      responses: {
        200: { description: 'Closing marked as PAID and payment recorded', content: { 'application/json': { schema: { $ref: '#/components/schemas/ClosingPaymentResult' } } } },
        400: { description: 'invalid_request: malformed body or invalid payer CNPJ check digits' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'Validation rejected the payment and nothing was written' },
        503: { description: 'closing_busy: the transaction was rolled back and can be retried' }
      }
    } },
    '/api/auth/login': { post: {
      operationId: 'login',
      summary: 'Open a session with email and password',
      description: 'Returns an access token, the first refresh token and the session cap. The access token carries a stable random session id (sid) that survives every refresh, so two sessions started in the same instant are still independent. Accounts with MFA enabled receive mfaRequired and a short-lived mfaToken instead of tokens.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email', 'password'], additionalProperties: false, properties: { email: { type: 'string', format: 'email', maxLength: 200 }, password: { type: 'string', minLength: 8, maxLength: 200 } } } } } },
      responses: {
        200: { description: 'Session opened, or an MFA challenge when the account requires a second factor', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthTokens' } } } },
        400: { description: 'invalid_request' },
        401: { description: 'invalid_credentials' },
        429: { description: 'too_many_requests: the login limiter refused the attempt' }
      }
    } },
    '/api/auth/refresh': { post: {
      operationId: 'refreshSession',
      summary: 'Rotate the refresh token of one session',
      description: 'The presented token is retired and replaced by a new one for the same session id, which is also carried by the new access token. Presenting an already rotated token twice is treated as reuse and revokes every session of the account. Two refusals are deliberate instead of reuse, and both answer 401 invalid_refresh_token while leaving every other session of the account working: a token whose session was deliberately revoked (by the owner or by logout), and a token retired by a rotation that raced the logout presented with that same token. The second case is decided per credential, never per session: the close persisted the exact refresh token it was presented with and the rotation it ended, so an older ancestor of the chain, or an earlier token of a session that was closed afterwards, is still read as reuse. The eight-hour session cap and the IP/user rate limits still apply.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['refreshToken'], additionalProperties: false, properties: { refreshToken: { type: 'string', pattern: '^[0-9a-f]{64}$' } } } } } },
      responses: {
        200: { description: 'Rotated tokens for the same session', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthTokens' } } } },
        400: { description: 'invalid_request' },
        401: { description: 'invalid_refresh_token, session_expired or a reuse refusal' },
        429: { description: 'too_many_requests: a temporary refusal that revokes nothing' }
      }
    } },
    '/api/auth/logout': { post: {
      operationId: 'logout',
      summary: 'End the session that owns a refresh token',
      description: 'Revokes the session of the presented refresh token as a deliberate act: a later retry of any of its rotated tokens is refused without revoking the account\'s other sessions. When rotation won the race and the presented token is already retired, the live successor of that same session is ended and the exact presented refresh token is persisted as the attribution of this close, so only that credential — and no other rotated token of the session — is later read as deliberate. The response is always success so logout stays idempotent.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['refreshToken'], additionalProperties: false, properties: { refreshToken: { type: 'string', pattern: '^[0-9a-f]{64}$' } } } } } },
      responses: { 200: { description: 'Session ended or already unknown', content: { 'application/json': { schema: { type: 'object', required: ['success'], properties: { success: { const: true } } } } } } }
    } },
    '/api/auth/me': { get: {
      operationId: 'getCurrentUser',
      summary: 'Read the signed-in account, including its creation date',
      description: 'Identity fields are unchanged; createdAt is the account registration date (users.created_at) and is the only addition. sessionExpiresAt is the session cap. Access tokens issued before session ids existed carry no sid and keep working only until their own expiry (ACCESS_TOKEN_TTL), which bounds the compatibility window; such a token cannot claim a current session in the session list.',
      responses: {
        200: { description: 'Current account', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthMe' } } } },
        401: { description: 'unauthorized: missing token, expired token, stale auth version or a revoked session' }
      }
    } },
    '/api/auth/sessions': { get: {
      operationId: 'listOwnSessions',
      summary: 'List the live sessions of the signed-in account',
      description: 'One entry per session id, never grouped by timestamps. Only safe metadata is exposed: no address, user agent, token or hash. expiresAt is the eight-hour session cap computed from startedAt, and current marks the session of the presented access token. Sessions ended by rotation reuse, logout, a credential change or a targeted revocation are not listed, even when a targeted revocation answered 409 session_revocation_partial: that answer means the session is already cut and only a sessionless token of an older build may outlive it until its own expiry. Legacy refresh rows written before session ids existed are adopted into one id per rotation chain on the next database open and are therefore listed from then on.',
      responses: {
        200: { description: 'Live sessions, most recently refreshed first', content: { 'application/json': { schema: { $ref: '#/components/schemas/SessionList' } } } },
        401: { description: 'unauthorized' }
      }
    } },
    '/api/auth/sessions/{id}': { delete: {
      operationId: 'revokeOwnSession',
      summary: 'Revoke one session of the signed-in account',
      description: 'Only a live session owned by the caller can be revoked. Any other id (another account\'s session or an unknown one) answers 404 session_not_found and revokes nothing, so the endpoint cannot be used to probe or affect foreign sessions. The revocation is always applied immediately: the session\'s refresh chain is cut (a late retry of a rotated token is refused without being read as reuse, so the other sessions survive) and its access tokens, which carry the same sid, stop working. A session may also still be behind an access token minted before session ids existed, which no revocation can reach; only the token\'s own expiry ends it. When such a token could still exist the answer is 409 session_revocation_partial: the revocation is already committed (revocationApplied and partial are true) and noSidAccessPossibleUntil names that residual until it expires on its own. Callers must not retry and must not present this as a failed revocation. Sessions created by this build have no residual and answer 200 with success, so modern sessions are always visibly and immediately revocable. current is true when the caller revoked its own session and must then sign in again.',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', minLength: 1, maxLength: 200 } }],
      responses: {
        200: { description: 'Session revoked', content: { 'application/json': { schema: { $ref: '#/components/schemas/SessionRevocation' } } } },
        401: { description: 'unauthorized' },
        404: { description: 'session_not_found: unknown or not owned by the caller; nothing was revoked' },
        409: { description: 'session_revocation_partial: the revocation was applied (refresh and sid access are cut now), but a sessionless access token minted before session ids existed may keep working until noSidAccessPossibleUntil', content: { 'application/json': { schema: { $ref: '#/components/schemas/SessionRevocationPartial' } } } }
      }
    } },
    '/api/auth/mfa/recovery-codes': { post: {
      operationId: 'regenerateRecoveryCodes',
      summary: 'Regenerate MFA recovery codes with one-time display',
      description: 'Requires the account password plus a valid TOTP code or an unused recovery code. The new codes are shown exactly once, in this response, and are stored only as hashes. Until POST /api/auth/mfa/recovery-codes/confirm succeeds the batch is pending: the codes cannot sign in and previously confirmed codes remain valid. Confirming keeps only this batch (every other batch is deleted) and never returns the codes again; a lost display must be regenerated from scratch, second factor included.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['password', 'code'], additionalProperties: false, properties: { password: { type: 'string', minLength: 1, maxLength: 200 }, code: { type: 'string', minLength: 1, maxLength: 100 } } } } } },
      responses: {
        200: { description: 'One-time recovery codes and the confirmation token', content: { 'application/json': { schema: { $ref: '#/components/schemas/RecoveryCodes' } } } },
        400: { description: 'invalid_request or invalid_mfa_credentials' },
        401: { description: 'unauthorized' },
        409: { description: 'mfa_not_enabled' },
        429: { description: 'too_many_requests' }
      }
    } },
    '/api/auth/mfa/recovery-codes/confirm': { post: {
      operationId: 'confirmRecoveryCodes',
      summary: 'Confirm the last regenerated recovery-code batch',
      description: 'Commits the pending batch so only those codes can sign in, deletes every other batch and returns success. It is idempotent for the same confirmation token, including an expired token whose batch was already confirmed; an unconfirmed expired batch is refused. No code is ever returned again.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['confirmationToken'], additionalProperties: false, properties: { confirmationToken: { type: 'string', minLength: 1 } } } } } },
      responses: {
        200: { description: 'Batch confirmed or already confirmed', content: { 'application/json': { schema: { type: 'object', required: ['success'], properties: { success: { const: true } } } } } },
        400: { description: 'invalid_recovery_confirmation' },
        401: { description: 'unauthorized' }
      }
    } }
  },
  components: { schemas: {
    AttendanceType: jsonSchema(attendanceTypeSchema),
    BillingMode: jsonSchema(billingModeSchema),
    HealthResponse: jsonSchema(healthResponseSchema),
    RateSchedule: jsonSchema(rateScheduleSchema),
    VisitCalculation: jsonSchema(visitCalculationSchema),
    VisitResult: jsonSchema(visitResultSchema),
    ClosingTerms: jsonSchema(closingTermsSchema),
    Client: jsonSchema(clientSchema),
    Contract: jsonSchema(contractSchema),
    Equipment: jsonSchema(equipmentSchema),
    Holiday: jsonSchema(holidaySchema),
    MonthlyClosing: jsonSchema(monthlyClosingSchema),
    ClosingPayment: jsonSchema(closingPaymentSchema),
    ClosingPaymentInput: jsonSchema(closingPaymentInputSchema),
    ClosingPaymentResult: jsonSchema(closingPaymentResultSchema),
    ServiceEntry: jsonSchema(serviceEntrySchema),
    EffectiveRateSchedule: jsonSchema(effectiveRateScheduleSchema),
    Material: jsonSchema(materialSchema),
    Attachment: jsonSchema(attachmentSchema),
    AuthUser: {
      type: 'object',
      required: ['id', 'name', 'email', 'mfaEnabled'],
      properties: { id: { type: 'string' }, name: { type: 'string' }, email: { type: 'string', format: 'email' }, mfaEnabled: { type: 'boolean' } }
    },
    AuthTokens: {
      description: 'Either a token pair for an opened session or an MFA challenge; never both.',
      oneOf: [
        {
          title: 'Opened session',
          type: 'object',
          required: ['accessToken', 'refreshToken', 'user', 'sessionExpiresAt'],
          additionalProperties: false,
          properties: {
            accessToken: { type: 'string', description: 'Bearer token for the API; its sid claim identifies the session' },
            refreshToken: { type: 'string', pattern: '^[0-9a-f]{64}$', description: 'Rotating secret, returned once per rotation' },
            user: { $ref: '#/components/schemas/AuthUser' },
            sessionExpiresAt: { type: 'string', format: 'date-time', description: 'Eight-hour session cap' }
          }
        },
        {
          title: 'MFA challenge',
          type: 'object',
          required: ['mfaRequired', 'mfaToken'],
          additionalProperties: false,
          properties: {
            mfaRequired: { const: true },
            mfaToken: { type: 'string', description: 'Short-lived challenge, only usable on the MFA and recovery login routes' }
          }
        }
      ]
    },
    AuthMe: {
      type: 'object',
      required: ['id', 'name', 'email', 'mfaEnabled', 'createdAt'],
      properties: {
        id: { type: 'string' }, name: { type: 'string' }, email: { type: 'string', format: 'email' }, mfaEnabled: { type: 'boolean' },
        createdAt: { type: 'string', format: 'date-time', description: 'Account registration date' },
        sessionExpiresAt: { type: 'string', format: 'date-time' }
      }
    },
    SessionSummary: {
      type: 'object',
      required: ['id', 'startedAt', 'lastRefreshedAt', 'expiresAt', 'current'],
      additionalProperties: false,
      properties: {
        id: { type: 'string', description: 'Random session id, stable across refreshes' },
        startedAt: { type: 'string', format: 'date-time' },
        lastRefreshedAt: { type: 'string', format: 'date-time' },
        expiresAt: { type: 'string', format: 'date-time', description: 'Session cap: startedAt + SESSION_HOURS' },
        current: { type: 'boolean', description: 'True for the session of the presented access token' }
      }
    },
    SessionList: {
      type: 'object',
      required: ['sessions'],
      properties: { sessions: { type: 'array', items: { $ref: '#/components/schemas/SessionSummary' } } }
    },
    SessionRevocation: {
      type: 'object',
      required: ['success', 'current'],
      additionalProperties: false,
      properties: { success: { const: true }, current: { type: 'boolean', description: 'True when the caller revoked its own session and must sign in again' } }
    },
    SessionRevocationPartial: {
      description: 'The revocation is committed: the refresh chain is cut and sid access is refused from now on. Only an access token minted without a sid before session ids existed may survive, until the instant it expires on its own.',
      type: 'object',
      required: ['error', 'message', 'revocationApplied', 'partial', 'current', 'noSidAccessPossibleUntil'],
      additionalProperties: false,
      properties: {
        error: { const: 'session_revocation_partial' },
        message: { type: 'string', description: 'pt-BR explanation: the session ended and the residual expires by itself' },
        revocationApplied: { const: true, description: 'The mutation happened; this is not a deferred or failed revocation' },
        partial: { const: true, description: 'The cutoff is complete except for the named residual' },
        current: { type: 'boolean', description: 'True when the caller revoked its own session and must sign in again' },
        noSidAccessPossibleUntil: { type: 'string', format: 'date-time', description: 'Expiry of the sessionless access token that may still work; nothing must be retried' }
      }
    },
    RecoveryCodes: {
      type: 'object',
      required: ['recoveryCodes', 'confirmationToken'],
      properties: {
        recoveryCodes: { type: 'array', minItems: 10, maxItems: 10, items: { type: 'string', pattern: '^[A-Z2-9]{4}(-[A-Z2-9]{4}){2}$' }, description: 'Displayed once; only hashes are stored' },
        confirmationToken: { type: 'string', description: 'Send to /confirm to activate the batch; expires in five minutes' }
      }
    }
  } }
};
const target = new URL('../openapi.json', import.meta.url);
const expected = `${JSON.stringify(document, null, 2)}\n`;
if (process.argv.includes('--check')) {
  const actual = await readFile(target, 'utf8').catch(() => '');
  if (actual !== expected) { console.error('OpenAPI is stale; run npm run openapi --workspace @rma/contracts'); process.exitCode = 1; }
} else {
  await writeFile(target, expected);
}
