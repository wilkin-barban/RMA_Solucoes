import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { attendanceTypeSchema, billingModeSchema, healthResponseSchema, rateScheduleSchema, visitCalculationSchema, visitResultSchema, closingTermsSchema, clientSchema, contractSchema, equipmentSchema, holidaySchema, monthlyClosingSchema, serviceEntrySchema, effectiveRateScheduleSchema, materialSchema, attachmentSchema, closingPaymentSchema, closingPaymentInputSchema, closingPaymentResultSchema } from '../dist/index.js';

const jsonSchema = schema => {
  const { $schema, ...body } = z.toJSONSchema(schema);
  return body;
};
const document = {
  openapi: '3.1.0',
  info: {
    title: 'RMA API', version: '1.0.0',
    description: 'Every response carries an x-correlation-id header: the id the caller sent in the x-correlation-id request header when it is a bounded token (letters, digits, dot, underscore or hyphen, 8-128 chars), or a server-generated UUID otherwise. Quote it when reporting a problem: the server log, the 5xx audit log and the audit rows written by that request all carry the same id. A caller may also send x-client (web | android) and x-app-version as log context; the authoritative application of a session is the one declared at login and stamped into the session, never a header.'
  },
  paths: {
    '/api/health': { get: { operationId: 'getHealth', responses: { 200: { description: 'Database is available', content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthResponse' } } } } } } },
    '/api/app/latest-release': {
      get: {
        operationId: 'getLatestAndroidRelease',
        summary: 'Read the latest published Android release (non-blocking update channel)',
        description: 'Public and read-only, like /api/health: the Android app checks it before and outside any session. It announces at most one release — the one published on the server filesystem at deployment time (APK + manifest with the release notes written in that same act). A release is announced only when it is complete: APK present, SHA-256 recorded and release notes written in pt-BR; without notes there is no announcement. When nothing is announced, every field is null. minSupportedVersionCode travels with the announcement and is null by default: the mechanism exists but is disabled, and nothing in the server ever rejects a request because of the client version.',
        responses: {
          200: { description: 'The announced release, or the all-null shape when none is announced', content: { 'application/json': { schema: { $ref: '#/components/schemas/AppLatestRelease' } } } }
        }
      }
    },
    '/api/app/download-apk': {
      get: {
        operationId: 'downloadAndroidApk',
        summary: 'Download the announced Android APK',
        description: 'Serves the exact APK file of the announced release; its SHA-256 is the one latest-release publishes, so the app verifies the download before offering the install. Answers 404 no_release while nothing is announced.',
        responses: {
          200: { description: 'The announced APK file', content: { 'application/vnd.android.package-archive': { schema: { type: 'string', format: 'binary' } } } },
          404: { description: 'no_release: no version is currently announced' }
        }
      }
    },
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
        description: 'Creation keeps the historical upsert behavior by date and never changes the enabled state. The write takes the next database-wide revision, so a date recreated after a delete starts above every revision ever issued and a stale client can never overwrite it. A date whose month already left DRAFT is refused with 409 closed_month_immutable and nothing is written.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['date', 'name', 'scope'], additionalProperties: false, properties: { date: { type: 'string', format: 'date' }, name: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' }, scope: { type: 'string', enum: ['national', 'state', 'municipal'] } } } } } },
        responses: {
          201: { description: 'Holiday stored with its new revision', content: { 'application/json': { schema: { $ref: '#/components/schemas/Holiday' } } } },
          400: { description: 'invalid_request: malformed date, name or scope' },
          401: { description: 'unauthorized' },
          409: { description: 'closed_month_immutable: the date belongs to a month that already left DRAFT' }
        }
      }
    },
    '/api/holidays/{date}': {
      parameters: [{ name: 'date', in: 'path', required: true, schema: { type: 'string', format: 'date' } }],
      put: {
        operationId: 'updateHoliday',
        summary: 'Change the name and scope of an existing holiday',
        description: 'The date is immutable and the enabled state is untouched. Send the revision you read: a stale revision, including one held for a deleted or reseeded date, is rejected with 409 holiday_version_conflict and nothing is written. Omitting the revision keeps the historical unconditional behavior for legacy callers. A date whose month already left DRAFT is refused with 409 closed_month_immutable and nothing is written.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name', 'scope'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' }, scope: { type: 'string', enum: ['national', 'state', 'municipal'] }, version: { type: 'integer', minimum: 0 } } } } } },
        responses: {
          200: { description: 'Holiday updated with its new revision', content: { 'application/json': { schema: { $ref: '#/components/schemas/Holiday' } } } },
          400: { description: 'invalid_request: malformed body' },
          401: { description: 'unauthorized' },
          404: { description: 'not_found: the date does not exist' },
          409: { description: 'closed_month_immutable or holiday_version_conflict: the month is closed or the revision is stale and nothing was written' }
        }
      },
      patch: {
        operationId: 'setHolidayEnabled',
        summary: 'Activate or deactivate an existing holiday',
        description: 'Only the enabled flag changes; name, scope and date stay untouched. Send the revision you read: a stale revision is rejected with 409 holiday_version_conflict and nothing is written. A disabled holiday is not treated as a holiday when classifying visits. A date whose month already left DRAFT is refused with 409 closed_month_immutable and nothing is written.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['enabled'], properties: { enabled: { type: 'boolean' }, version: { type: 'integer', minimum: 0 } }, additionalProperties: false } } } },
        responses: {
          200: { description: 'Holiday with its new revision', content: { 'application/json': { schema: { $ref: '#/components/schemas/Holiday' } } } },
          400: { description: 'invalid_request: malformed body' },
          401: { description: 'unauthorized' },
          404: { description: 'not_found: the date does not exist' },
          409: { description: 'closed_month_immutable or holiday_version_conflict: the month is closed or the revision is stale and nothing was written' }
        }
      },
      delete: {
        operationId: 'deleteHoliday',
        summary: 'Delete a holiday from the calendar',
        description: 'Deleting a holiday whose month already left DRAFT is refused with 409 closed_month_immutable and nothing is written. Reopen the closing first.',
        responses: {
          204: { description: 'Holiday deleted' },
          400: { description: 'invalid_request: malformed date' },
          401: { description: 'unauthorized' },
          404: { description: 'not_found: the date does not exist' },
          409: { description: 'closed_month_immutable: the date belongs to a month that already left DRAFT' }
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
      description: 'Returns an access token, the first refresh token and the session cap. The access token carries a stable random session id (sid) that survives every refresh, so two sessions started in the same instant are still independent. Accounts with MFA enabled receive mfaRequired and a short-lived mfaToken instead of tokens. The optional client field declares which application opens the session (web | android) and deviceName names the device; the server validates the value, stamps it into the session (refresh row and the origin claim of every access token) and inherits it on every refresh, so audit rows and session lists can tell the applications apart. Absent means web, which is what every client predating the field is.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email', 'password'], additionalProperties: false, properties: { email: { type: 'string', format: 'email', maxLength: 200 }, password: { type: 'string', minLength: 8, maxLength: 200 }, client: { type: 'string', enum: ['web', 'android'], description: 'Application opening the session; absent means web' }, deviceName: { type: 'string', minLength: 1, maxLength: 120, description: 'Free-text device name shown in the session list' } } } } } },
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
    },
    put: {
      operationId: 'updateCurrentUser',
      summary: 'Update the name and email of the signed-in account',
      description: 'Changing the email requires the current password and revokes every session of the account, this one included; the answer then carries sessionsRevoked true and the caller must sign in again with the new email. A name-only change keeps the session. Validation failures answer 400 invalid_request with the Zod issues.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name', 'email'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 120 }, email: { type: 'string', format: 'email', maxLength: 200 }, currentPassword: { type: 'string', maxLength: 200, description: 'Required only when the email changes' } } } } } },
      responses: {
        200: { description: 'Updated account; sessionsRevoked is present only after an email change', content: { 'application/json': { schema: { type: 'object', required: ['id', 'name', 'email', 'mfaEnabled'], properties: { id: { type: 'string' }, name: { type: 'string' }, email: { type: 'string', format: 'email' }, mfaEnabled: { type: 'boolean' }, sessionsRevoked: { type: 'boolean' } } } } } },
        400: { description: 'invalid_request with the Zod issues, or invalid_current_password' },
        401: { description: 'unauthorized' },
        409: { description: 'email_in_use: another account already holds the email' }
      }
    }
  },
    '/api/auth/sessions': { get: {
      operationId: 'listOwnSessions',
      summary: 'List the live sessions of the signed-in account',
      description: 'One entry per session id, never grouped by timestamps. Only safe metadata is exposed: no address, user agent, token or hash. expiresAt is the eight-hour session cap computed from startedAt, and current marks the session of the presented access token. clientOrigin and deviceName state which application opened the session and on which declared device, so the list can tell web and Android sessions apart; sessions opened before the origin was tracked report web and a null deviceName. Sessions ended by rotation reuse, logout, a credential change or a targeted revocation are not listed, even when a targeted revocation answered 409 session_revocation_partial: that answer means the session is already cut and only a sessionless token of an older build may outlive it until its own expiry. Legacy refresh rows written before session ids existed are adopted into one id per rotation chain on the next database open and are therefore listed from then on.',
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
    } },
  '/api/auth/login/mfa': {
    post: {
      operationId: 'completeMfaLogin',
      summary: 'Complete a pending sign-in with a TOTP code',
      description: 'Exchanges the mfaToken issued by login (valid five minutes) and a six-digit authenticator code for a session. A wrong code answers 401 invalid_mfa_code; an unknown or expired token answers 401 invalid_mfa_challenge. Five failed attempts answer 429 too_many_requests.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['mfaToken', 'code'], additionalProperties: false, properties: { mfaToken: { type: 'string', minLength: 1, maxLength: 512 }, code: { type: 'string', pattern: '^[0-9]{6}$' }, client: { type: 'string', enum: ['web', 'android'], description: 'Application opening the session; absent means web' }, deviceName: { type: 'string', minLength: 1, maxLength: 120 } } } } } },
      responses: {
        200: { description: 'Opened session', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthTokens' } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'invalid_mfa_challenge or invalid_mfa_code' },
        429: { description: 'too_many_requests: too many failed attempts' }
      }
    }
  },
  '/api/auth/login/recovery': {
    post: {
      operationId: 'completeRecoveryLogin',
      summary: 'Complete a pending sign-in with a recovery code',
      description: 'Exchanges the mfaToken issued by login and one unused recovery code for a session; the code is consumed. A wrong or already used code answers 401 invalid_recovery_code; an unknown or expired token answers 401 invalid_mfa_challenge. Five failed attempts answer 429 too_many_requests.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['mfaToken', 'code'], additionalProperties: false, properties: { mfaToken: { type: 'string', minLength: 1, maxLength: 512 }, code: { type: 'string', minLength: 1, maxLength: 100 }, client: { type: 'string', enum: ['web', 'android'], description: 'Application opening the session; absent means web' }, deviceName: { type: 'string', minLength: 1, maxLength: 120 } } } } } },
      responses: {
        200: { description: 'Opened session', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthTokens' } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'invalid_mfa_challenge or invalid_recovery_code' },
        429: { description: 'too_many_requests: too many failed attempts' }
      }
    }
  },
  '/api/auth/me/password': {
    put: {
      operationId: 'changeCurrentPassword',
      summary: 'Change the password of the signed-in account',
      description: 'Requires the current password. A successful change bumps the auth version and revokes every session of the account, the calling one included, so the caller must sign in again. A wrong current password answers 400 invalid_current_password; reusing the current password answers 409 password_unchanged.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['currentPassword', 'newPassword'], additionalProperties: false, properties: { currentPassword: { type: 'string', minLength: 1, maxLength: 200 }, newPassword: { type: 'string', minLength: 8, maxLength: 200 } } } } } },
      responses: {
        200: { description: 'Password changed and every session revoked', content: { 'application/json': { schema: { type: 'object', required: ['success'], properties: { success: { type: 'boolean', const: true } } } } } },
        400: { description: 'invalid_request with the Zod issues, or invalid_current_password' },
        401: { description: 'unauthorized' },
        409: { description: 'password_unchanged: the new password equals the current one' },
        429: { description: 'too_many_requests: too many failed attempts' }
      }
    }
  },
  '/api/auth/device-keys': {
    post: {
      operationId: 'registerDeviceKey',
      summary: 'Register an Android device public key for biometric password reset',
      description: 'Authenticated. publicKey is the X.509 SubjectPublicKeyInfo (DER) of an EC P-256 key from Android Keystore, base64 encoded. A key that is not a valid EC P-256 SPKI answers 400 invalid_public_key; registering the same key twice answers 409 device_key_already_registered.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['publicKey'], additionalProperties: false, properties: { publicKey: { type: 'string', minLength: 1, maxLength: 2000 }, label: { type: 'string', minLength: 1, maxLength: 120 } } } } } },
      responses: {
        201: { description: 'Registered device key', content: { 'application/json': { schema: { type: 'object', required: ['id', 'label', 'createdAt', 'lastUsedAt'], properties: { id: { type: 'string' }, label: { type: ['string', 'null'] }, createdAt: { type: 'string' }, lastUsedAt: { type: ['string', 'null'] } } } } } },
        400: { description: 'invalid_request or invalid_public_key' },
        401: { description: 'unauthorized' },
        409: { description: 'device_key_already_registered' }
      }
    },
    get: {
      operationId: 'listDeviceKeys',
      summary: 'List the active device keys of the signed-in account',
      description: 'Authenticated. Revoked keys are not listed.',
      responses: {
        200: { description: 'Active device keys', content: { 'application/json': { schema: { type: 'object', required: ['deviceKeys'], properties: { deviceKeys: { type: 'array', items: { type: 'object', required: ['id', 'label', 'createdAt', 'lastUsedAt'], properties: { id: { type: 'string' }, label: { type: ['string', 'null'] }, createdAt: { type: 'string' }, lastUsedAt: { type: ['string', 'null'] } } } } } } } } },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/auth/device-keys/{id}': {
    delete: {
      operationId: 'revokeDeviceKey',
      summary: 'Revoke a device key',
      description: 'Authenticated and requires the current password in the body. A wrong current password answers 400 invalid_current_password; an unknown, foreign or already revoked key answers 404 device_key_not_found. Revoking also spends every pending reset challenge of the key.',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['currentPassword'], additionalProperties: false, properties: { currentPassword: { type: 'string', minLength: 1, maxLength: 200 } } } } } },
      responses: {
        200: { description: 'Device key revoked', content: { 'application/json': { schema: { type: 'object', required: ['success'], properties: { success: { type: 'boolean', const: true } } } } } },
        400: { description: 'invalid_request or invalid_current_password' },
        401: { description: 'unauthorized' },
        404: { description: 'device_key_not_found' },
        429: { description: 'too_many_requests' }
      }
    }
  },
  '/api/auth/device-reset/challenge': {
    post: {
      operationId: 'requestDeviceResetChallenge',
      summary: 'Issue a single-use device reset challenge',
      description: 'Authenticated (the app session is alive). Returns a nonce (base64url) bound to the user and the chosen key, valid for 5 minutes and single use; issuing a new challenge spends the previous unused ones of that key. Only the SHA-256 hash of the nonce is stored.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['keyId'], additionalProperties: false, properties: { keyId: { type: 'string', minLength: 1, maxLength: 200 } } } } } },
      responses: {
        200: { description: 'Challenge issued', content: { 'application/json': { schema: { type: 'object', required: ['keyId', 'nonce', 'expiresAt'], properties: { keyId: { type: 'string' }, nonce: { type: 'string' }, expiresAt: { type: 'string' } } } } } },
        400: { description: 'invalid_request' },
        401: { description: 'unauthorized' },
        404: { description: 'device_key_not_found' }
      }
    }
  },
  '/api/auth/device-reset/confirm': {
    post: {
      operationId: 'confirmDeviceReset',
      summary: 'Reset the password by signing a device challenge',
      description: "Authenticated. The signature is ES256 (ECDSA with SHA-256, SHA256withECDSA on Android) in ASN.1 DER, base64 encoded, over the exact UTF-8 string 'RMA-DEVICE-RESET-V1\\n<user_id>\\n<key_id>\\n<nonce>\\n<sha256-hex-lowercase(newPassword)>' with no trailing newline. A missing, used or expired nonce, a revoked or foreign key or an invalid signature all answer the same generic 401 invalid_device_reset. Reusing the current password answers 409 password_unchanged. On success the password hash is replaced, auth_version is bumped, every session of the account is revoked and a fresh token pair is returned so the app stays signed in (client defaults to android on this route).",
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['keyId', 'nonce', 'signature', 'newPassword'], additionalProperties: false, properties: { keyId: { type: 'string', minLength: 1, maxLength: 200 }, nonce: { type: 'string', minLength: 1, maxLength: 200 }, signature: { type: 'string', minLength: 1, maxLength: 2000 }, newPassword: { type: 'string', minLength: 8, maxLength: 200 }, client: { type: 'string', enum: ['web', 'android'], description: 'Application opening the session; absent means android on this route' }, deviceName: { type: 'string', minLength: 1, maxLength: 120 } } } } } },
      responses: {
        200: { description: 'Password reset and new session opened', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthTokens' } } } },
        400: { description: 'invalid_request' },
        401: { description: 'unauthorized, or invalid_device_reset with a generic pt-BR message' },
        409: { description: 'password_unchanged' },
        429: { description: 'too_many_requests' }
      }
    }
  },
  '/api/auth/password-reset/verify': {
    post: {
      operationId: 'verifyPasswordResetFactor',
      summary: 'Verify an MFA factor to start a public password reset',
      description: "Public. Accepts a 6-digit TOTP code or an unused MFA recovery code for the account named by email. A valid recovery code is consumed in this step. On success returns resetToken: a JWT with purpose 'password-reset', 10 minutes of life, bound to the account's auth_version and carrying the via used (mfa_totp | mfa_recovery) in its via claim, which the reset endpoint reads to audit the reset. Every failure — unknown account, account without MFA, wrong code — answers the identical 401 invalid_reset_code, so the endpoint never reveals whether an account exists. Five failed attempts answer 429 too_many_requests.",
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email', 'code'], additionalProperties: false, properties: { email: { type: 'string', format: 'email', maxLength: 200 }, code: { type: 'string', minLength: 1, maxLength: 100 } } } } } },
      responses: {
        200: { description: 'Reset token issued', content: { 'application/json': { schema: { type: 'object', required: ['resetToken'], properties: { resetToken: { type: 'string' } } } } } },
        400: { description: 'invalid_request' },
        401: { description: 'invalid_reset_code (identical for every failure)' },
        429: { description: 'too_many_requests' }
      }
    }
  },
  '/api/auth/password-reset': {
    post: {
      operationId: 'resetPasswordWithToken',
      summary: 'Set a new password with a reset token',
      description: "Public. Exchanges a resetToken from /api/auth/password-reset/verify for a new password: the token's purpose, expiry and auth_version binding are verified, the password hash is replaced, auth_version is bumped and every session of the account is revoked. MFA is NOT disabled. Reusing the current password answers 409 password_unchanged; an expired, wrong-purpose or superseded token answers 401 invalid_reset_token. On success a fresh token pair is returned.",
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['resetToken', 'newPassword'], additionalProperties: false, properties: { resetToken: { type: 'string', minLength: 1 }, newPassword: { type: 'string', minLength: 8, maxLength: 200 }, client: { type: 'string', enum: ['web', 'android'], description: 'Application opening the session; absent means web' }, deviceName: { type: 'string', minLength: 1, maxLength: 120 } } } } } },
      responses: {
        200: { description: 'Password reset and new session opened', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthTokens' } } } },
        400: { description: 'invalid_request' },
        401: { description: 'invalid_reset_token' },
        409: { description: 'password_unchanged' }
      }
    }
  },
  '/api/auth/mfa/setup': {
    post: {
      operationId: 'startMfaSetup',
      summary: 'Start (or restart) TOTP enrollment for the signed-in account',
      description: 'Stores a pending secret and returns it with its otpauth URL for the authenticator app. MFA stays disabled until the enable route confirms a code from this secret; calling setup again replaces the pending secret.',
      responses: {
        200: { description: 'Pending secret to enroll', content: { 'application/json': { schema: { type: 'object', required: ['secret', 'otpauth', 'mfaEnabled'], properties: { secret: { type: 'string' }, otpauth: { type: 'string', description: 'otpauth:// URL for QR enrollment' }, mfaEnabled: { type: 'boolean', const: false } } } } } },
        401: { description: 'unauthorized' },
        409: { description: 'mfa_already_enabled: disable MFA before enrolling again' }
      }
    }
  },
  '/api/auth/mfa/enable': {
    post: {
      operationId: 'enableMfa',
      summary: 'Confirm TOTP enrollment and enable MFA',
      description: 'Confirms a code from the pending secret, enables MFA, issues the one-time recovery codes and revokes every session of the account, the calling one included. The recovery codes are shown only in this answer.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['code'], additionalProperties: false, properties: { code: { type: 'string', pattern: '^[0-9]{6}$' } } } } } },
      responses: {
        200: { description: 'MFA enabled with its one-time recovery codes', content: { 'application/json': { schema: { type: 'object', required: ['mfaEnabled', 'sessionsRevoked', 'recoveryCodes'], properties: { mfaEnabled: { type: 'boolean', const: true }, sessionsRevoked: { type: 'boolean', const: true }, recoveryCodes: { type: 'array', minItems: 10, maxItems: 10, items: { type: 'string', pattern: '^[A-Z2-9]{4}(-[A-Z2-9]{4}){2}$' }, description: 'Displayed once; only hashes are stored' } } } } } },
        400: { description: 'invalid_request with the Zod issues, or invalid_mfa_code' },
        401: { description: 'unauthorized' },
        409: { description: 'mfa_setup_required: no pending enrollment' },
        429: { description: 'too_many_requests: too many failed attempts' }
      }
    }
  },
  '/api/auth/mfa/disable': {
    post: {
      operationId: 'disableMfa',
      summary: 'Disable MFA for the signed-in account',
      description: 'Requires the account password plus a current TOTP code or an unused recovery code. Disabling clears the secret and the recovery codes and revokes every session of the account, the calling one included.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['password', 'code'], additionalProperties: false, properties: { password: { type: 'string', minLength: 1, maxLength: 200 }, code: { type: 'string', minLength: 1, maxLength: 100 } } } } } },
      responses: {
        200: { description: 'MFA disabled and every session revoked', content: { 'application/json': { schema: { type: 'object', required: ['success', 'sessionsRevoked'], properties: { success: { type: 'boolean', const: true }, sessionsRevoked: { type: 'boolean', const: true } } } } } },
        400: { description: 'invalid_request with the Zod issues, or invalid_mfa_credentials' },
        401: { description: 'unauthorized' },
        409: { description: 'mfa_not_enabled' },
        429: { description: 'too_many_requests: too many failed attempts' }
      }
    }
  },
  '/api/clients': {
    get: {
      operationId: 'listClients',
      summary: 'List the active clients',
      responses: {
        200: { description: 'Active clients in creation order', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Client' } } } } },
        401: { description: 'unauthorized' }
      }
    },
    post: {
      operationId: 'createClient',
      summary: 'Create a client',
      description: 'The CNPJ must be valid (the documented CNPJ rules, including the alphanumeric format) and unique among active clients; a duplicate answers 409 cnpj_already_used with the message and the id of the client that already holds it. The optional contact fields endereco and whatsapp are stored trimmed and blank values normalize to null. Validation failures answer 400 invalid_request with the Zod issues.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name', 'cnpj'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 200 }, cnpj: { $ref: '#/components/schemas/Cnpj' }, endereco: { type: 'string', maxLength: 300 }, whatsapp: { type: 'string', maxLength: 32 } } } } } },
      responses: {
        201: { description: 'Created client', content: { 'application/json': { schema: { $ref: '#/components/schemas/Client' } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        409: { description: 'cnpj_already_used: the answer also carries message and clientId' }
      }
    }
  },
  '/api/clients/{id}': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    put: {
      operationId: 'updateClient',
      summary: 'Update a client name, CNPJ and contact fields',
      description: 'The CNPJ is optional: omitting it keeps the stored one. A changed CNPJ must be valid and unique among active clients. The optional contact fields endereco and whatsapp are kept when omitted and cleared when sent blank or whitespace-only. Validation failures answer 400 invalid_request with the Zod issues.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 200 }, cnpj: { $ref: '#/components/schemas/Cnpj' }, endereco: { type: 'string', maxLength: 300 }, whatsapp: { type: 'string', maxLength: 32 } } } } } },
      responses: {
        200: { description: 'Updated client', content: { 'application/json': { schema: { $ref: '#/components/schemas/Client' } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'cnpj_already_used: the answer also carries message and clientId' }
      }
    },
    delete: {
      operationId: 'trashClient',
      summary: 'Move a client to the trash',
      description: 'Soft delete: the client leaves every active read and can be restored or purged from the trash. Refused while the client still has active contracts (client_has_contracts) or equipment (client_has_equipments).',
      responses: {
        204: { description: 'Client moved to the trash' },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'client_has_contracts or client_has_equipments' }
      }
    }
  },
  '/api/clients/{id}/restore': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    post: {
      operationId: 'restoreClient',
      summary: 'Restore a trashed client',
      description: 'Refused when the client is not in the trash (client_not_deleted) or when another active client already holds its CNPJ (cnpj_already_used).',
      responses: {
        200: { description: 'Restored client', content: { 'application/json': { schema: { $ref: '#/components/schemas/Client' } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'client_not_deleted or cnpj_already_used' }
      }
    }
  },
  '/api/clients/cnpj-conflicts': {
    get: {
      operationId: 'listCnpjConflicts',
      summary: 'List active clients that share a normalized CNPJ',
      description: 'Remediation aid for legacy duplicates: groups of two or more active clients holding the same normalized CNPJ, most recently created group first. New writes are blocked by the uniqueness rule, so conflicts can only come from older data.',
      responses: {
        200: { description: 'Conflicting CNPJ groups; empty when there are none', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/CnpjConflict' } } } } },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/equipments': {
    get: {
      operationId: 'listEquipments',
      summary: 'List equipment with its usage',
      description: 'Every active equipment with its visit count, last visit date and the contracts it served. The optional clientId query filters to one client and must be a UUID.',
      parameters: [{ name: 'clientId', in: 'query', required: false, schema: { type: 'string', format: 'uuid' } }],
      responses: {
        200: { description: 'Equipment rows with usage', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/EquipmentWithUsage' } } } } },
        400: { description: 'invalid_request: clientId is not a UUID' },
        401: { description: 'unauthorized' }
      }
    },
    post: {
      operationId: 'createEquipment',
      summary: 'Create an equipment for a client',
      description: 'category is free text and defaults to other. Validation failures answer 400 invalid_request with the Zod issues; an unknown client answers 404 not_found; an exact name already used by another equipment of the same client answers 409 equipment_name_duplicated.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name', 'clientId'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 200 }, clientId: { type: 'string', format: 'uuid' }, category: { type: 'string', maxLength: 80 } } } } } },
      responses: {
        201: { description: 'Created equipment', content: { 'application/json': { schema: { $ref: '#/components/schemas/EquipmentView' } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found: the client does not exist' },
        409: { description: 'equipment_name_duplicated: the client already has an equipment with this name' }
      }
    }
  },
  '/api/equipments/{id}': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    put: {
      operationId: 'updateEquipment',
      summary: 'Update an equipment',
      description: 'Moving an equipment that already has visits to a different client is refused with 409 equipment_has_entries; a name that another equipment of the target client already uses is refused with 409 equipment_name_duplicated; a category change is always allowed. Validation failures answer 400 invalid_request with the Zod issues.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name', 'clientId'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 200 }, clientId: { type: 'string', format: 'uuid' }, category: { type: 'string', maxLength: 80 } } } } } },
      responses: {
        200: { description: 'Updated equipment', content: { 'application/json': { schema: { $ref: '#/components/schemas/EquipmentView' } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'equipment_has_entries or equipment_name_duplicated' }
      }
    },
    delete: {
      operationId: 'deleteEquipment',
      summary: 'Delete an equipment',
      description: 'Hard delete. Refused with 409 equipment_has_entries while any entry links the equipment.',
      responses: {
        204: { description: 'Equipment deleted' },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'equipment_has_entries' }
      }
    }
  },
  '/api/equipments/{id}/usage': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    get: {
      operationId: 'getEquipmentUsage',
      summary: 'Read one equipment with every visit that linked it',
      responses: {
        200: { description: 'Equipment with its visits, most recent first', content: { 'application/json': { schema: { $ref: '#/components/schemas/EquipmentUsageDetail' } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' }
      }
    }
  },
  '/api/contracts': {
    get: {
      operationId: 'listContracts',
      summary: 'List the active contracts',
      description: 'Active contracts in creation order, optionally filtered to one client with the clientId query (must be a UUID). Rows carry the stored active flag and createdAt on top of the Contract fields (see ContractRecord).',
      parameters: [{ name: 'clientId', in: 'query', required: false, schema: { type: 'string', format: 'uuid' } }],
      responses: {
        200: { description: 'Active contracts', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/ContractRecord' } } } } },
        400: { description: 'invalid_request: clientId is not a UUID' },
        401: { description: 'unauthorized' }
      }
    },
    post: {
      operationId: 'createContract',
      summary: 'Create a contract',
      description: 'Only clientId is required; the rest defaults: HOURLY billing, zero included visits and fee, VARIABLE type, zero monthly fee and a 30-day payment term. On FIXED_MONTHLY contracts the billing mode is forced to HOURLY and the included visits and retainer fee are forced to zero. Validation failures answer 400 invalid_request with the Zod issues; an unknown client answers 404 not_found. The answer is the Contract plus active true.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['clientId'], additionalProperties: false, properties: { clientId: { type: 'string', format: 'uuid' }, billingMode: { $ref: '#/components/schemas/BillingMode' }, includedVisits: { type: 'integer', minimum: 0, default: 0 }, retainerFeeCents: { type: 'integer', minimum: 0, default: 0 }, contractType: { type: 'string', enum: ['VARIABLE', 'FIXED_MONTHLY'], default: 'VARIABLE' }, monthlyFeeCents: { type: 'integer', minimum: 0, default: 0 }, paymentTermDays: { type: 'integer', minimum: 0, default: 30 } } } } } },
      responses: {
        201: { description: 'Created contract, with active true', content: { 'application/json': { schema: { allOf: [{ $ref: '#/components/schemas/Contract' }, { type: 'object', required: ['active'], properties: { active: { type: 'boolean', const: true } } }] } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found: the client does not exist' }
      }
    }
  },
  '/api/contracts/trash': {
    get: {
      operationId: 'listTrashedContracts',
      summary: 'List the trashed contracts',
      responses: {
        200: { description: 'Trashed contracts, most recently trashed first', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/TrashedContract' } } } } },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/contracts/{id}': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    put: {
      operationId: 'updateContract',
      summary: 'Update a contract',
      description: 'Every field is optional and only the sent ones change. The type derivation is reapplied: FIXED_MONTHLY forces HOURLY billing with zero included visits and fee. Changing billingMode, includedVisits, retainerFeeCents, contractType or monthlyFeeCents of a contract that already has a month that left DRAFT answers 409 closed_month_immutable; paymentTermDays remains editable. Switching the contract type of a contract that already has entries answers 409 contract_type_has_entries. Validation failures answer 400 invalid_request with the Zod issues. The answer is the Contract plus its active flag.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', additionalProperties: false, properties: { billingMode: { $ref: '#/components/schemas/BillingMode' }, includedVisits: { type: 'integer', minimum: 0 }, retainerFeeCents: { type: 'integer', minimum: 0 }, contractType: { type: 'string', enum: ['VARIABLE', 'FIXED_MONTHLY'] }, monthlyFeeCents: { type: 'integer', minimum: 0 }, paymentTermDays: { type: 'integer', minimum: 0 } } } } } },
      responses: {
        200: { description: 'Updated contract, with its active flag', content: { 'application/json': { schema: { allOf: [{ $ref: '#/components/schemas/Contract' }, { type: 'object', required: ['active'], properties: { active: { type: 'boolean' } } }] } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'closed_month_immutable or contract_type_has_entries' }
      }
    },
    delete: {
      operationId: 'trashContract',
      summary: 'Move a contract to the trash',
      description: 'Soft delete: the contract leaves every active read and can be restored or purged from the trash. Refused while the contract has entries (contract_has_entries) or closings (contract_has_closings).',
      responses: {
        204: { description: 'Contract moved to the trash' },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'contract_has_entries or contract_has_closings' }
      }
    }
  },
  '/api/contracts/{id}/restore': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    post: {
      operationId: 'restoreContract',
      summary: 'Restore a trashed contract',
      description: 'Refused when the contract is not in the trash (contract_not_deleted) or when its client is in the trash (client_trashed): restore the client first.',
      responses: {
        200: { description: 'Restored contract', content: { 'application/json': { schema: { $ref: '#/components/schemas/ContractRecord' } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'contract_not_deleted or client_trashed' }
      }
    }
  },
  '/api/contracts/{id}/rates': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    get: {
      operationId: 'listRateSchedules',
      summary: 'List the rate schedules (vigências) of a contract',
      description: 'Flat stored rows, most recent start first. An unknown contract id answers an empty list: this read does not check that the contract exists.',
      responses: {
        200: { description: 'Rate schedules of the contract', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/RateScheduleRow' } } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' }
      }
    },
    post: {
      operationId: 'createRateSchedule',
      summary: 'Create a rate schedule (vigência)',
      description: 'The schedule must not overlap another one and must not reuse a start date (409 overlapping_rate_schedule or duplicate_effective_from), and it must not reach into a month that already left DRAFT (409 closed_month_immutable). An open previous schedule is closed the day before the new one starts, whether or not the new one brings its own end date; a previous schedule with an explicit end that covers the new start is an overlap, never silently shortened. Omitting effectiveTo ends the new schedule the day before the next one starts. Note the answer keeps the nested write-side shape (EffectiveRateSchedule, with effectiveTo as stored after chaining), unlike the flat rows the list and update routes return.',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/RateScheduleWrite' } } } },
      responses: {
        201: { description: 'Created schedule in the nested EffectiveRateSchedule shape', content: { 'application/json': { schema: { $ref: '#/components/schemas/EffectiveRateSchedule' } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found: the contract does not exist' },
        409: { description: 'duplicate_effective_from, overlapping_rate_schedule or closed_month_immutable' }
      }
    }
  },
  '/api/contracts/{id}/rates/{rateId}': {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      { name: 'rateId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
    ],
    put: {
      operationId: 'updateRateSchedule',
      summary: 'Update a rate schedule (vigência)',
      description: 'The same overlap and start-date rules as create apply, and the edit must not leave a day that already has entries without a covering schedule (409 coverage_gap) nor reach into a month that already left DRAFT (409 closed_month_immutable). The answer is the flat stored row.',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/RateScheduleWrite' } } } },
      responses: {
        200: { description: 'Updated schedule as a flat row', content: { 'application/json': { schema: { $ref: '#/components/schemas/RateScheduleRow' } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'duplicate_effective_from, overlapping_rate_schedule, coverage_gap or closed_month_immutable' }
      }
    },
    delete: {
      operationId: 'deleteRateSchedule',
      summary: 'Delete a rate schedule (vigência)',
      description: 'Refused for the only schedule of the contract (409 last_rate_schedule), when the removal would leave a day that already has entries uncovered (409 coverage_gap), and when it reaches into a month that already left DRAFT (409 closed_month_immutable).',
      responses: {
        204: { description: 'Schedule deleted' },
        400: { description: 'invalid_request: an id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'last_rate_schedule, coverage_gap or closed_month_immutable' }
      }
    }
  },
  '/api/entries': {
    get: {
      operationId: 'listEntries',
      summary: 'List the entries of one contract month',
      description: 'contractId and month must be sent together or not at all; with neither, the answer is every stored entry. Entries come in date order with their equipment ids, materials and attachments.',
      parameters: [
        { name: 'contractId', in: 'query', required: false, schema: { type: 'string', format: 'uuid' } },
        { name: 'month', in: 'query', required: false, schema: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' } }
      ],
      responses: {
        200: { description: 'Entries', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/EntryView' } } } } },
        400: { description: 'invalid_request: contractId and month must be sent together, or a value is malformed' },
        401: { description: 'unauthorized' }
      }
    },
    post: {
      operationId: 'createEntry',
      summary: 'Create a service entry (lançamento)',
      description: 'The save calculates the visit inside its own transaction before persisting: a chargeable visit on a date no rate schedule covers is rejected with 409 missing_rate_schedule and nothing is stored, while an included, unbilled (sem cobrança) or absent visit on such a date is stored at R$ 0,00. The answer carries the calculated amountCents so the caller never re-reads the row to price it. Repeating a create with an already stored clientUuid answers 200 with idempotent true and the stored entry. A month that already left DRAFT refuses the write (409 closed_month_immutable); a retainer save that would push an earlier visit out of the included quota without a covering schedule answers 409 quota_shift_requires_rate. An exact repetition of a stored visit — same contract, date, start, end and attendance type — is refused with 409 duplicate_visit naming the visit that already exists; two services on the same day with their own schedules stay allowed. chargeTreatment is required on FIXED_MONTHLY contracts and refused elsewhere; a holiday flag on a date that is not a registered holiday answers 400 invalid_holiday; equipment of another client answers 400 equipment_client_mismatch; a visit whose start equals its end answers 409 equal_start_end.',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/EntrySaveInput' } } } },
      responses: {
        201: { description: 'Created entry with its calculated amount', content: { 'application/json': { schema: { $ref: '#/components/schemas/EntrySaveResult' } } } },
        200: { description: 'Idempotent replay: the clientUuid was already stored', content: { 'application/json': { schema: { $ref: '#/components/schemas/EntrySaveResult' } } } },
        400: { description: 'invalid_request, invalid_holiday, duplicate_equipment, charge_treatment_not_supported, charge_treatment_required or equipment_client_mismatch' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found: the contract does not exist' },
        409: { description: 'closed_month_immutable, quota_shift_requires_rate, duplicate_visit, missing_rate_schedule or equal_start_end' }
      }
    }
  },
  '/api/entries/preview': {
    post: {
      operationId: 'previewEntry',
      summary: 'Price an entry without saving it',
      description: 'Runs the same calculation a save would run, against the month as it stands, and persists nothing. The preview of a stored entry excludes that entry itself from the included-quota count when the body carries its id. Invalid visit times answer 422 invalid_visit_times; a chargeable visit with no covering schedule answers 409 missing_rate_schedule; a visit whose start equals its end answers 409 equal_start_end.',
      requestBody: { required: true, content: { 'application/json': { schema: { allOf: [{ $ref: '#/components/schemas/EntrySaveInput' }, { type: 'object', properties: { id: { type: 'string', format: 'uuid', description: 'Id of the stored entry being edited, when the preview is for an update' } } }] } } } },
      responses: {
        200: { description: 'The priced visit', content: { 'application/json': { schema: { $ref: '#/components/schemas/EntryCalculation' } } } },
        400: { description: 'invalid_request, invalid_holiday, charge_treatment_not_supported or charge_treatment_required' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found: the contract does not exist' },
        409: { description: 'missing_rate_schedule or equal_start_end' },
        422: { description: 'invalid_visit_times: the visit times do not form a priceable visit' }
      }
    }
  },
  '/api/entries/{id}': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    get: {
      operationId: 'getEntry',
      summary: 'Read one entry',
      responses: {
        200: { description: 'The entry', content: { 'application/json': { schema: { $ref: '#/components/schemas/EntryView' } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' }
      }
    },
    put: {
      operationId: 'updateEntry',
      summary: 'Update a service entry',
      description: 'Same validation and in-transaction calculation as create: moving the visit to a contract of another client is refused with 400 contract_client_mismatch and nothing is written. Moving the visit to a date no schedule covers is rejected with 409 missing_rate_schedule and the stored entry is left untouched. An edit that would land the visit exactly on another visit of the same contract (same date, start, end and attendance type) is refused with 409 duplicate_visit; saving a visit with its own unchanged slot is not a duplicate of itself. The answer carries the recalculated amountCents. A month that already left DRAFT refuses the write (409 closed_month_immutable); a visit whose start equals its end answers 409 equal_start_end.',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/EntrySaveInput' } } } },
      responses: {
        200: { description: 'Updated entry with its recalculated amount', content: { 'application/json': { schema: { $ref: '#/components/schemas/EntrySaveResult' } } } },
        400: { description: 'invalid_request, invalid_holiday, duplicate_equipment, charge_treatment_not_supported, charge_treatment_required, equipment_client_mismatch or contract_client_mismatch' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found: the entry or destination contract does not exist' },
        409: { description: 'closed_month_immutable, quota_shift_requires_rate, duplicate_visit, missing_rate_schedule or equal_start_end' }
      }
    },
    delete: {
      operationId: 'deleteEntry',
      summary: 'Delete a service entry',
      description: 'Refused in a month that already left DRAFT (409 closed_month_immutable), while the entry still has parts (409 entry_has_parts, with the parts count in the answer) and while the entry still has attachments (409 entry_has_attachments, with the attachments count in the answer). Attachments are managed only in the Android app, so they must be removed there before the entry can be deleted.',
      responses: {
        204: { description: 'Entry deleted' },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'closed_month_immutable, entry_has_parts or entry_has_attachments' }
      }
    }
  },
  '/api/entries/{id}/calculation': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    get: {
      operationId: 'calculateEntry',
      summary: 'Recalculate one stored entry',
      description: 'Prices the stored visit against the current month, schedules and holidays, without persisting anything. A chargeable visit with no covering schedule answers 409 missing_rate_schedule; invalid stored times answer 422 invalid_visit_times.',
      responses: {
        200: { description: 'The priced visit', content: { 'application/json': { schema: { $ref: '#/components/schemas/EntryCalculation' } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found, or contract_not_found when the entry contract no longer resolves' },
        409: { description: 'missing_rate_schedule' },
        422: { description: 'invalid_visit_times' }
      }
    }
  },
  '/api/entries/{id}/attachments': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    post: {
      operationId: 'uploadEntryAttachment',
      summary: 'Attach a photo to an entry',
      description: 'Multipart upload of a single file field. Only JPEG and PNG are accepted and the type is verified from the file bytes, not the declared type; the limit is 2 MB. The stored filename is generated; the answer filename is the sanitized original name. A month whose closing already left DRAFT refuses the upload with 409 closing_closed; reads stay open.',
      requestBody: { required: true, content: { 'multipart/form-data': { schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } } } },
      responses: {
        201: { description: 'Stored attachment', content: { 'application/json': { schema: { type: 'object', required: ['id', 'filename', 'contentType', 'size'], properties: { id: { type: 'string', format: 'uuid' }, filename: { type: 'string' }, contentType: { type: 'string', enum: ['image/jpeg', 'image/png'] }, size: { type: 'integer', minimum: 1 } } } } } },
        400: { description: 'invalid_request or file_required' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'closing_closed: the month of the entry already left DRAFT' },
        413: { description: 'file_too_large: over the 2 MB limit' },
        415: { description: 'unsupported_media_type: not a JPEG or PNG upload (file bytes, declared file type, or a non-multipart request)' }
      }
    }
  },
  '/api/entries/{id}/attachments/{attachmentId}': {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      { name: 'attachmentId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
    ],
    get: {
      operationId: 'downloadEntryAttachment',
      summary: 'Download an entry attachment',
      responses: {
        200: { description: 'The stored image bytes', content: { 'image/jpeg': { schema: { type: 'string', format: 'binary' } }, 'image/png': { schema: { type: 'string', format: 'binary' } } } },
        400: { description: 'invalid_request: an id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' }
      }
    },
    delete: {
      operationId: 'deleteEntryAttachment',
      summary: 'Delete an entry attachment',
      responses: {
        204: { description: 'Attachment deleted' },
        400: { description: 'invalid_request: an id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'closing_closed: the month of the entry already left DRAFT' }
      }
    }
  },
  '/api/parts': {
    get: {
      operationId: 'listPartsByEntry',
      summary: 'List the parts (peças) of one entry',
      description: 'The entryId query is required and must be a UUID. Parts come in creation order, each with its photo count.',
      parameters: [{ name: 'entryId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }],
      responses: {
        200: { description: 'Parts of the entry', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/PartView' } } } } },
        400: { description: 'invalid_request: entryId is missing or not a UUID' },
        401: { description: 'unauthorized' }
      }
    },
    post: {
      operationId: 'createPart',
      summary: 'Add a part (peça) to an entry',
      description: 'The equipment must belong to the same client as the entry (400 equipment_client_mismatch) and must be linked to that entry in entry_equipments (400 equipment_not_linked). Parts always add to the month total, including on visits covered by the included quota. A month whose closing already left DRAFT refuses the write (409 closing_closed). Validation failures answer 400 invalid_request with the Zod issues.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['entryId', 'equipmentId', 'name', 'costCents'], additionalProperties: false, properties: { entryId: { type: 'string', format: 'uuid' }, equipmentId: { type: 'string', format: 'uuid' }, name: { type: 'string', minLength: 1, maxLength: 200 }, costCents: { type: 'integer', minimum: 0 }, notes: { type: 'string', maxLength: 2000 } } } } } },
      responses: {
        201: { description: 'Created part', content: { 'application/json': { schema: { $ref: '#/components/schemas/PartView' } } } },
        400: { description: 'invalid_request with the Zod issues, entry_required, equipment_client_mismatch or equipment_not_linked' },
        401: { description: 'unauthorized' },
        409: { description: 'closing_closed: the month of the entry is already closed' }
      }
    }
  },
  '/api/parts/{id}': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    put: {
      operationId: 'updatePart',
      summary: 'Update a part (peça)',
      description: 'Sending version pins the expected revision: a mismatch answers 409 part_version_conflict with the current version in the answer. Omitting version updates unconditionally. The equipment must belong to the same client as the entry (400 equipment_client_mismatch) and be linked to the entry in entry_equipments (400 equipment_not_linked). A month whose closing already left DRAFT refuses the write (409 closing_closed).',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['equipmentId', 'name', 'costCents'], additionalProperties: false, properties: { equipmentId: { type: 'string', format: 'uuid' }, name: { type: 'string', minLength: 1, maxLength: 200 }, costCents: { type: 'integer', minimum: 0 }, notes: { type: 'string', maxLength: 2000 }, version: { type: 'integer', minimum: 0 } } } } } },
      responses: {
        200: { description: 'Updated part', content: { 'application/json': { schema: { $ref: '#/components/schemas/PartView' } } } },
        400: { description: 'invalid_request with the Zod issues, equipment_client_mismatch or equipment_not_linked' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'closing_closed or part_version_conflict' }
      }
    },
    delete: {
      operationId: 'deletePart',
      summary: 'Delete a part (peça) and its photos',
      description: 'A month whose closing already left DRAFT refuses the write (409 closing_closed).',
      responses: {
        204: { description: 'Part deleted' },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'closing_closed' }
      }
    }
  },
  '/api/equipments/{id}/parts': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    get: {
      operationId: 'listPartsByEquipment',
      summary: 'List the parts (peças) installed on one equipment',
      description: 'Parts in creation order, each with its entry date, contract and photo references.',
      responses: {
        200: { description: 'Parts of the equipment', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/EquipmentPartView' } } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' }
      }
    }
  },
  '/api/parts/{id}/photos': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    get: {
      operationId: 'listPartPhotos',
      summary: 'List the photos of a part',
      responses: {
        200: { description: 'Photos of the part, before photos first', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/PartPhoto' } } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' }
      }
    },
    post: {
      operationId: 'uploadPartPhoto',
      summary: 'Upload a before/after photo of a part',
      description: 'Multipart upload with a file field and a kind field (BEFORE or AFTER). Only JPEG and PNG are accepted, verified from the file bytes; the limit is 10 MB and at most five photos per kind per part. Uploading the same bytes twice for the same kind answers 409 photo_duplicate. A month whose closing already left DRAFT refuses the write (409 closing_closed).',
      requestBody: { required: true, content: { 'multipart/form-data': { schema: { type: 'object', required: ['file', 'kind'], properties: { file: { type: 'string', format: 'binary' }, kind: { type: 'string', enum: ['BEFORE', 'AFTER'] } } } } } },
      responses: {
        201: { description: 'Stored photo', content: { 'application/json': { schema: { $ref: '#/components/schemas/PartPhoto' } } } },
        400: { description: 'invalid_request, file_required, single_file_required or invalid_kind' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'closing_closed, photo_limit_reached or photo_duplicate' },
        413: { description: 'file_too_large: over the 10 MB limit' },
        415: { description: 'unsupported_media_type: not a JPEG or PNG' },
        500: { description: 'photo_store_failed: the file could not be stored' }
      }
    }
  },
  '/api/parts/{id}/photos/{photoId}': {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      { name: 'photoId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
    ],
    get: {
      operationId: 'downloadPartPhoto',
      summary: 'Download a part photo',
      description: 'Answers the stored image bytes with a private, no-store cache policy.',
      responses: {
        200: { description: 'The stored image bytes', content: { 'image/jpeg': { schema: { type: 'string', format: 'binary' } }, 'image/png': { schema: { type: 'string', format: 'binary' } } } },
        400: { description: 'invalid_request: an id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' }
      }
    },
    delete: {
      operationId: 'deletePartPhoto',
      summary: 'Delete a part photo',
      description: 'The row is deleted in an IMMEDIATE transaction that revalidates the closing; a month whose closing already left DRAFT refuses the write (409 closing_closed). The stored file is removed after the commit; a failed unlink is logged while the row stays deleted.',
      responses: {
        204: { description: 'Photo deleted' },
        400: { description: 'invalid_request: an id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'closing_closed' }
      }
    }
  },
  '/api/contracts/{id}/months/{month}/summary': {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      { name: 'month', in: 'path', required: true, schema: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' } }
    ],
    get: {
      operationId: 'getMonthSummary',
      summary: 'Read the priced summary of one contract month',
      description: 'Live while the closing is a draft (or absent), frozen in the closing snapshot once it leaves DRAFT. The answer is the MonthSummary plus the client name. A chargeable entry with no covering schedule makes the whole month unpriceable and answers 409 missing_rate_schedule.',
      responses: {
        200: { description: 'The priced month, with clientName', content: { 'application/json': { schema: { $ref: '#/components/schemas/MonthSummary' } } } },
        400: { description: 'invalid_request: the id is not a UUID or the month is malformed' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found: the contract does not exist' },
        409: { description: 'missing_rate_schedule' }
      }
    }
  },
  '/api/history': {
    get: {
      operationId: 'listHistory',
      summary: 'List the closing history archive',
      description: 'One row per existing closing (months without a closing never appear), most recent month first. Drafts are included only with includeDraft=true. Filters combine: client (name or CNPJ text), clientId, contractId, year, month, contractType and paymentStatus (pending or paid).',
      parameters: [
        { name: 'client', in: 'query', required: false, schema: { type: 'string' } },
        { name: 'clientId', in: 'query', required: false, schema: { type: 'string', format: 'uuid' } },
        { name: 'contractId', in: 'query', required: false, schema: { type: 'string', format: 'uuid' } },
        { name: 'year', in: 'query', required: false, schema: { type: 'string', pattern: '^[0-9]{4}$' } },
        { name: 'month', in: 'query', required: false, schema: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' } },
        { name: 'contractType', in: 'query', required: false, schema: { type: 'string', enum: ['VARIABLE', 'FIXED_MONTHLY'] } },
        { name: 'paymentStatus', in: 'query', required: false, schema: { type: 'string', enum: ['pending', 'paid'] } },
        { name: 'includeDraft', in: 'query', required: false, schema: { type: 'string', enum: ['true', 'false'] } }
      ],
      responses: {
        200: { description: 'History rows', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/HistoryRow' } } } } },
        400: { description: 'invalid_request: a filter value is malformed' },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/closings': {
    get: {
      operationId: 'listClosings',
      summary: 'List closings',
      description: 'Closings in creation order, optionally filtered by contractId and month.',
      parameters: [
        { name: 'contractId', in: 'query', required: false, schema: { type: 'string', format: 'uuid' } },
        { name: 'month', in: 'query', required: false, schema: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' } }
      ],
      responses: {
        200: { description: 'Closings', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/ClosingView' } } } } },
        400: { description: 'invalid_request: a filter value is malformed' },
        401: { description: 'unauthorized' }
      }
    },
    post: {
      operationId: 'createClosing',
      summary: 'Create a monthly closing in DRAFT',
      description: 'One closing per contract and month: a second create answers 409 closing_exists. Creating prices the month, so a chargeable entry with no covering schedule answers 409 missing_rate_schedule. Validation failures answer 400 invalid_request with the Zod issues.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['contractId', 'month'], additionalProperties: false, properties: { contractId: { type: 'string', format: 'uuid' }, month: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' } } } } } },
      responses: {
        201: { description: 'Created closing identity', content: { 'application/json': { schema: { type: 'object', required: ['id', 'contractId', 'month', 'state'], properties: { id: { type: 'string', format: 'uuid' }, contractId: { type: 'string', format: 'uuid' }, month: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' }, state: { type: 'string', const: 'DRAFT' } } } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found: the contract does not exist' },
        409: { description: 'closing_exists or missing_rate_schedule' }
      }
    }
  },
  '/api/closings/{id}': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    get: {
      operationId: 'getClosing',
      summary: 'Read one closing with its payments and events',
      responses: {
        200: { description: 'The closing detail', content: { 'application/json': { schema: { $ref: '#/components/schemas/ClosingDetail' } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' }
      }
    }
  },
  '/api/closings/{id}/transition': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    post: {
      operationId: 'transitionClosing',
      summary: 'Move a closing to SENT, BILLED or PAID',
      description: 'The state machine only moves forward one step at a time (DRAFT to SENT to BILLED to PAID); anything else answers 409 invalid_transition. Leaving DRAFT freezes the priced snapshot. Moving to PAID goes through the payment route semantics: the payment fields are validated by the documented ClosingPayment rules, an invoice below the frozen total answers 409 invoice_below_calculated_total, and a body without payment data answers 409 payment_validation_required. A concurrent write on the same closing answers 503 closing_busy.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['to'], additionalProperties: false, properties: { to: { type: 'string', enum: ['SENT', 'BILLED', 'PAID'] }, reason: { type: 'string', maxLength: 500 } } } } } },
      responses: {
        200: { description: 'The closing identity and its new state', content: { 'application/json': { schema: { type: 'object', required: ['id', 'state'], properties: { id: { type: 'string', format: 'uuid' }, state: { type: 'string', enum: ['SENT', 'BILLED', 'PAID'] } } } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'invalid_transition, payment_validation_required, invoice_below_calculated_total or missing_rate_schedule' },
        503: { description: 'closing_busy: a concurrent write holds the closing' }
      }
    }
  },
  '/api/closings/{id}/invoice': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    put: {
      operationId: 'registerClosingInvoice',
      summary: 'Register or correct the external invoice of a closing',
      description: 'Only on a frozen closing (SENT or BILLED): a draft answers 409 closing_not_frozen and a paid closing answers 409 paid_closing_immutable. An invoice total below the frozen assessed total is recorded as evidence with differenceCents < 0 and matchesTotal false, but it cannot advance the closing: marking it BILLED or paying it answers 409 invoice_below_calculated_total until the invoice matches or exceeds the assessed total. A higher total becomes the official document and the answer reports differenceCents and matchesTotal. Omitting dueDate derives it from the contract payment term. A concurrent write answers 503 closing_busy.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['number', 'totalCents', 'issuedAt'], additionalProperties: false, properties: { number: { type: 'string', minLength: 1, maxLength: 200 }, totalCents: { type: 'integer', minimum: 0 }, issuedAt: { type: 'string', format: 'date' }, dueDate: { type: 'string', format: 'date' } } } } } },
      responses: {
        200: { description: 'The registered invoice and its comparison with the frozen total', content: { 'application/json': { schema: { type: 'object', required: ['invoiceNumber', 'invoiceTotalCents', 'invoiceIssuedAt', 'dueDate', 'differenceCents', 'matchesTotal'], properties: { invoiceNumber: { type: 'string' }, invoiceTotalCents: { type: 'integer', minimum: 0 }, invoiceIssuedAt: { type: 'string', format: 'date' }, dueDate: { type: ['string', 'null'], format: 'date' }, differenceCents: { type: ['integer', 'null'] }, matchesTotal: { type: ['boolean', 'null'] } } } } } },
        400: { description: 'invalid_request with the Zod issues, or invalid_payment_term' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'paid_closing_immutable, closing_not_frozen or invalid_closing_snapshot' },
        503: { description: 'closing_busy: a concurrent write holds the closing' }
      }
    }
  },
  '/api/closings/{id}/reopen': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    post: {
      operationId: 'reopenClosing',
      summary: 'Reopen a closing back to DRAFT',
      description: 'A reason is required and recorded in the event trail. Reopening a paid closing is refused while its payment history conflicts with the legacy record (409 legacy_history_conflict); reopening a draft answers 409 invalid_transition. A concurrent write answers 503 closing_busy.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['reason'], additionalProperties: false, properties: { reason: { type: 'string', minLength: 1, maxLength: 500 } } } } } },
      responses: {
        200: { description: 'The closing identity back in DRAFT', content: { 'application/json': { schema: { type: 'object', required: ['id', 'state'], properties: { id: { type: 'string', format: 'uuid' }, state: { type: 'string', const: 'DRAFT' } } } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'invalid_transition or legacy_history_conflict' },
        503: { description: 'closing_busy: a concurrent write holds the closing' }
      }
    }
  },
  '/api/closings/{id}/pdf': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    get: {
      operationId: 'downloadClosingPdf',
      summary: 'Download the closing statement PDF (fechamento)',
      description: 'Renders the internal statement from the live month while the closing is a draft and from the frozen snapshot afterwards. A generation failure answers 500 pdf_generation_failed with a detail message.',
      responses: {
        200: { description: 'The PDF document', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        500: { description: 'pdf_generation_failed' }
      }
    }
  },
  '/api/notifications': {
    get: {
      operationId: 'listNotifications',
      summary: 'List the open notifications of the notification center',
      description: 'Unresolved notifications, danger first, then most recent. includeDismissed=true also returns dismissed ones. The list is derived from frozen closing data and is refreshed by the refresh route and by the panel on open.',
      parameters: [{ name: 'includeDismissed', in: 'query', required: false, schema: { type: 'string', enum: ['true', 'false'] } }],
      responses: {
        200: { description: 'Notifications', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/NotificationItem' } } } } },
        400: { description: 'invalid_request: includeDismissed is not true or false' },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/notifications/refresh': {
    post: {
      operationId: 'refreshNotifications',
      summary: 'Recompute the notification conditions',
      description: 'Resolves conditions that no longer hold, opens new ones and never revives a dismissed condition. The answer reports how many conditions were refreshed.',
      responses: {
        200: { description: 'Refresh outcome', content: { 'application/json': { schema: { type: 'object', required: ['refreshed'], properties: { refreshed: { type: 'integer', minimum: 0 } } } } } },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/notifications/{id}/dismiss': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    patch: {
      operationId: 'dismissNotification',
      summary: 'Dismiss a notification',
      description: 'A dismissed notification stays dismissed across refreshes. Dismissing an already dismissed or unknown notification answers 404 not_found.',
      responses: {
        200: { description: 'The dismissed notification', content: { 'application/json': { schema: { $ref: '#/components/schemas/NotificationItem' } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' }
      }
    }
  },
  '/api/inbox': {
    get: {
      operationId: 'listInbox',
      summary: 'List the caller\'s notification mailbox (centro de avisos)',
      description: 'The per-user mailbox of Fase 0.3: one delivery per user and server fact, keyed by a unique source_key, with its own read state. It is NOT the web notification center at /api/notifications (the currently open conditions, a bare array): facts are generated from server events whichever application caused them, including the web, and stay as history after the condition resolves. Listing sweeps in any new facts first (idempotent), then answers the page and the caller\'s unread count. Items are newest first. afterId pages to items newer than the given one (polling), beforeId to older ones; the two are mutually exclusive and an unknown cursor answers 400 invalid_request.',
      parameters: [
        { name: 'afterId', in: 'query', required: false, schema: { type: 'string', format: 'uuid' } },
        { name: 'beforeId', in: 'query', required: false, schema: { type: 'string', format: 'uuid' } },
        { name: 'limit', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 } }
      ],
      responses: {
        200: { description: 'The mailbox page and unread count', content: { 'application/json': { schema: { $ref: '#/components/schemas/InboxPage' } } } },
        400: { description: 'invalid_request: malformed query or unknown cursor' },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/inbox/read-all': {
    post: {
      operationId: 'markAllInboxRead',
      summary: 'Mark every mailbox item of the caller as read',
      responses: {
        200: { description: 'How many items were newly marked', content: { 'application/json': { schema: { type: 'object', required: ['updated', 'unreadCount'], properties: { updated: { type: 'integer', minimum: 0 }, unreadCount: { type: 'integer', const: 0 } } } } } },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/inbox/{id}/read': {
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    post: {
      operationId: 'markInboxItemRead',
      summary: 'Mark one mailbox item as read',
      description: 'Reading is scoped to the caller: an id that belongs to another user answers 404 not_found, exactly like an unknown id. Marking an already read item keeps its first read time.',
      responses: {
        200: { description: 'The item, now read', content: { 'application/json': { schema: { $ref: '#/components/schemas/InboxItem' } } } },
        400: { description: 'invalid_request: the id is not a UUID' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' }
      }
    }
  },
  '/api/support/radar': {
    get: {
      operationId: 'getOperationalRadar',
      summary: 'Read the operational radar projection',
      description: 'Business-API projection of the support radar: navigation identifiers only, never amounts or customer identities. At most three items are listed (a deliberate limit) and total carries the full pendency count. This route belongs to the business contract even though it lives under /api/support; the rest of the support surface (chat, guide, diagnostics) is not part of the contract. Session tokens without a session id are refused.',
      responses: {
        200: { description: 'Radar items and the full pendency total', content: { 'application/json': { schema: { $ref: '#/components/schemas/OperationalRadar' } } } },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/support/notices': {
    get: {
      operationId: 'getSupportNotices',
      summary: 'Read whether support has a pending notice for the panel',
      description: 'Business-API projection consumed by the panel badge; the rest of the support surface is not part of the contract.',
      responses: {
        200: { description: 'Pending-notice flag', content: { 'application/json': { schema: { type: 'object', required: ['hasPending'], properties: { hasPending: { type: 'boolean' } } } } } },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/trash': {
    get: {
      operationId: 'getTrash',
      summary: 'Read the combined trash',
      description: 'Trashed clients and contracts in one read, most recently trashed first, for the trash (lixeira) view.',
      responses: {
        200: { description: 'Trashed clients and contracts', content: { 'application/json': { schema: { $ref: '#/components/schemas/TrashSummary' } } } },
        401: { description: 'unauthorized' }
      }
    }
  },
  '/api/trash/purge': {
    post: {
      operationId: 'purgeTrash',
      summary: 'Permanently delete trashed clients, contracts, or both',
      description: 'Irreversible. A safety backup of the database is taken immediately before anything is removed and its path comes back in the answer; if the backup keeps changing while it is copied, the purge aborts with 503 backup_stale and can simply be retried. A trashed client that still holds a live contract blocks the purge with 409 purge_blocked.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['kind'], additionalProperties: false, properties: { kind: { type: 'string', enum: ['clients', 'contracts', 'all'] } } } } } },
      responses: {
        200: { description: 'Removed counts and the safety backup path', content: { 'application/json': { schema: { $ref: '#/components/schemas/PurgeResult' } } } },
        400: { description: 'invalid_request with the Zod issues' },
        401: { description: 'unauthorized' },
        409: { description: 'purge_blocked: a trashed client still holds a live contract' },
        500: { description: 'purge_failed' },
        503: { description: 'backup_stale: the safety backup kept changing; retry' }
      }
    }
  },
  '/api/audit': {
    get: {
      operationId: 'listAuditEvents',
      summary: 'List the audit trail',
      description: 'Audit events, most recent first. limit defaults to 100 and accepts 1 to 1000; offset paginates.',
      parameters: [
        { name: 'limit', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: 1000, default: 100 } },
        { name: 'offset', in: 'query', required: false, schema: { type: 'integer', minimum: 0, default: 0 } }
      ],
      responses: {
        200: { description: 'Audit events', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/AuditEvent' } } } } },
        400: { description: 'invalid_request: limit or offset is malformed' },
        401: { description: 'unauthorized' }
      }
    }
  }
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
      required: ['id', 'startedAt', 'lastRefreshedAt', 'expiresAt', 'current', 'clientOrigin', 'deviceName'],
      additionalProperties: false,
      properties: {
        id: { type: 'string', description: 'Random session id, stable across refreshes' },
        startedAt: { type: 'string', format: 'date-time' },
        lastRefreshedAt: { type: 'string', format: 'date-time' },
        expiresAt: { type: 'string', format: 'date-time', description: 'Session cap: startedAt + SESSION_HOURS' },
        current: { type: 'boolean', description: 'True for the session of the presented access token' },
        clientOrigin: { type: 'string', enum: ['web', 'android'], description: 'Application that opened the session, declared at login and inherited on every refresh. Sessions opened before this field existed are web sessions and report web.' },
        deviceName: { type: ['string', 'null'], description: 'Device name declared at login, or null when the client declared none' }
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
    },
    ContractRecord: {
      description: 'A contract as the list, trash and restore reads return it: the Contract fields plus the active flag and the creation timestamp the stored row carries, which the write-side Contract schema does not model.',
      type: 'object',
      required: ['id', 'clientId', 'billingMode', 'includedVisits', 'retainerFeeCents', 'contractType', 'monthlyFeeCents', 'paymentTermDays', 'active', 'createdAt'],
      properties: {
        id: { type: 'string', format: 'uuid' }, clientId: { type: 'string', format: 'uuid' },
        billingMode: { $ref: '#/components/schemas/BillingMode' },
        includedVisits: { type: 'integer', minimum: 0 }, retainerFeeCents: { type: 'integer', minimum: 0 },
        contractType: { type: 'string', enum: ['VARIABLE', 'FIXED_MONTHLY'] },
        monthlyFeeCents: { type: 'integer', minimum: 0 }, paymentTermDays: { type: 'integer', minimum: 0 },
        active: { type: 'boolean' }, createdAt: { type: ['string', 'null'], format: 'date-time' }
      }
    },
    RateScheduleRow: {
      description: 'A stored rate schedule (vigência) in the flat shape the rates reads and the rate update return. The nested EffectiveRateSchedule schema is the write-side shape the create route answers and validates; reads flatten the parameters onto the row.',
      type: 'object',
      required: ['id', 'contractId', 'effectiveFrom', 'effectiveTo', 'normalStart', 'normalEnd', 'extraEnd', 'normalRateCents', 'extraRateCents', 'specialRateCents', 'lunchMinutes', 'dinnerMinutes'],
      properties: {
        id: { type: 'string', format: 'uuid' }, contractId: { type: 'string', format: 'uuid' },
        effectiveFrom: { type: 'string', format: 'date' },
        effectiveTo: { type: ['string', 'null'], format: 'date', description: 'Null while the schedule is open-ended' },
        normalStart: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        normalEnd: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        extraEnd: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        normalRateCents: { type: 'integer', minimum: 0 }, extraRateCents: { type: 'integer', minimum: 0 }, specialRateCents: { type: 'integer', minimum: 0 },
        lunchMinutes: { type: 'integer', minimum: 0, maximum: 1440 }, dinnerMinutes: { type: 'integer', minimum: 0, maximum: 1440 }
      }
    },
    RateScheduleWrite: {
      description: 'Flat rate schedule write body shared by the create and update rate routes. The contract id always comes from the path. effectiveTo may be null (open-ended); on create, omitting it ends the schedule the day before the next one starts, and an open previous schedule is closed the day before the new one starts. lunchMinutes and dinnerMinutes default to 60.',
      type: 'object',
      required: ['effectiveFrom', 'normalStart', 'normalEnd', 'extraEnd', 'normalRateCents', 'extraRateCents', 'specialRateCents'],
      additionalProperties: false,
      properties: {
        effectiveFrom: { type: 'string', format: 'date' },
        effectiveTo: { type: ['string', 'null'], format: 'date', default: null },
        normalStart: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        normalEnd: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        extraEnd: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        normalRateCents: { type: 'integer', minimum: 0 }, extraRateCents: { type: 'integer', minimum: 0 }, specialRateCents: { type: 'integer', minimum: 0 },
        lunchMinutes: { type: 'integer', minimum: 0, maximum: 1440, default: 60 },
        dinnerMinutes: { type: 'integer', minimum: 0, maximum: 1440, default: 60 }
      }
    },
    EquipmentView: {
      description: 'A stored equipment row. The write-side Equipment schema does not model category, but every read and write answer carries it.',
      type: 'object',
      required: ['id', 'clientId', 'name', 'category'],
      properties: {
        id: { type: 'string', format: 'uuid' }, clientId: { type: 'string', format: 'uuid' },
        name: { type: 'string' }, category: { type: 'string', description: 'Free category label; defaults to other on create' }
      }
    },
    EquipmentWithUsage: {
      description: 'An equipment row with its visit usage aggregated across every entry that linked it.',
      allOf: [
        { $ref: '#/components/schemas/EquipmentView' },
        { type: 'object', required: ['usage'], properties: { usage: { type: 'object', required: ['visits', 'lastVisit', 'contractIds'], properties: { visits: { type: 'integer', minimum: 0 }, lastVisit: { type: ['string', 'null'], format: 'date' }, contractIds: { type: 'array', items: { type: 'string', format: 'uuid' } } } } } }
      ]
    },
    EquipmentVisit: {
      type: 'object',
      required: ['id', 'date', 'start', 'end', 'attendance', 'contractId', 'billingMode', 'workedMinutes'],
      properties: {
        id: { type: 'string', format: 'uuid' }, date: { type: 'string', format: 'date' },
        start: { type: ['string', 'null'] }, end: { type: ['string', 'null'] },
        attendance: { $ref: '#/components/schemas/AttendanceType' },
        contractId: { type: 'string', format: 'uuid' }, billingMode: { $ref: '#/components/schemas/BillingMode' },
        workedMinutes: { type: 'integer', minimum: 0, description: 'Raw start-to-end minutes, overnight visits wrapping past midnight; zero for absences' }
      }
    },
    EquipmentUsageDetail: {
      description: 'An equipment row with every visit that linked it, most recent first.',
      allOf: [
        { $ref: '#/components/schemas/EquipmentView' },
        { type: 'object', required: ['visits'], properties: { visits: { type: 'array', items: { $ref: '#/components/schemas/EquipmentVisit' } } } }
      ]
    },
    EntryMaterial: {
      description: 'A material stored on an entry. Unlike the write-side Material, a stored row always carries its id and its unit price may be null when none was recorded.',
      type: 'object',
      required: ['id', 'description', 'quantity', 'unitPriceCents'],
      properties: {
        id: { type: 'string', format: 'uuid' }, description: { type: 'string' },
        quantity: { type: 'number', exclusiveMinimum: 0 },
        unitPriceCents: { type: ['integer', 'null'], minimum: 0 }
      }
    },
    EntryView: {
      description: 'A stored service entry as the entry routes return it. start, end, chargeTreatment and note are null when unset; lunchMinutes and dinnerMinutes are null unless the operator pinned an explicit meal duration for that visit.',
      type: 'object',
      required: ['id', 'clientUuid', 'contractId', 'date', 'attendance', 'start', 'end', 'lunch', 'dinner', 'lunchMinutes', 'dinnerMinutes', 'holiday', 'chargeTreatment', 'note', 'createdAt', 'equipmentIds', 'materials', 'attachments'],
      properties: {
        id: { type: 'string', format: 'uuid' }, clientUuid: { type: 'string', format: 'uuid' }, contractId: { type: 'string', format: 'uuid' },
        date: { type: 'string', format: 'date' }, attendance: { $ref: '#/components/schemas/AttendanceType' },
        start: { type: ['string', 'null'], pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' }, end: { type: ['string', 'null'], pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        lunch: { type: 'boolean' }, dinner: { type: 'boolean' },
        lunchMinutes: { type: ['integer', 'null'], minimum: 0, maximum: 1440 }, dinnerMinutes: { type: ['integer', 'null'], minimum: 0, maximum: 1440 },
        holiday: { type: 'boolean' },
        chargeTreatment: { type: ['string', 'null'], enum: ['INCLUDED', 'EXTRA', null], description: 'Only meaningful on FIXED_MONTHLY contracts' },
        note: { type: ['string', 'null'] },
        createdAt: { type: 'string', format: 'date-time' },
        equipmentIds: { type: 'array', items: { type: 'string', format: 'uuid' } },
        materials: { type: 'array', items: { $ref: '#/components/schemas/EntryMaterial' } },
        attachments: { type: 'array', items: { $ref: '#/components/schemas/Attachment' } }
      }
    },
    EntrySaveInput: {
      description: 'The entry write body shared by create, update and preview. clientUuid is the idempotency key of a create. chargeTreatment is required on FIXED_MONTHLY contracts and refused on every other contract type.',
      type: 'object',
      required: ['clientUuid', 'contractId', 'date', 'attendance'],
      additionalProperties: false,
      properties: {
        clientUuid: { type: 'string', format: 'uuid' }, contractId: { type: 'string', format: 'uuid' },
        date: { type: 'string', format: 'date' }, attendance: { $ref: '#/components/schemas/AttendanceType' },
        start: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' }, end: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        lunch: { type: 'boolean', default: false }, dinner: { type: 'boolean', default: false },
        lunchMinutes: { type: ['integer', 'null'], minimum: 0, maximum: 1440 }, dinnerMinutes: { type: ['integer', 'null'], minimum: 0, maximum: 1440 },
        holiday: { type: 'boolean', default: false },
        chargeTreatment: { type: 'string', enum: ['INCLUDED', 'EXTRA'] },
        note: { type: 'string', maxLength: 2000 },
        equipmentIds: { type: 'array', items: { type: 'string', format: 'uuid' }, default: [] },
        materials: { type: 'array', items: { $ref: '#/components/schemas/Material' }, default: [] }
      }
    },
    EntrySaveResult: {
      description: 'The saved entry (EntryView) plus the amount the save itself calculated inside its transaction, so the caller never has to ask for it again row by row. Create answers 201, or 200 with idempotent true when the clientUuid was already stored; in that replay amountCents is present only while the stored row still calculates. Update answers 200 and always carries amountCents.',
      allOf: [
        { $ref: '#/components/schemas/EntryView' },
        { type: 'object', properties: { amountCents: { type: 'integer', minimum: 0 }, idempotent: { type: 'boolean' } } }
      ]
    },
    AppliedRateSchedule: {
      description: 'The rate schedule a calculation applied, in flat stored shape without its contract id and end date.',
      type: 'object',
      required: ['id', 'effectiveFrom', 'normalStart', 'normalEnd', 'extraEnd', 'normalRateCents', 'extraRateCents', 'specialRateCents', 'lunchMinutes', 'dinnerMinutes'],
      properties: {
        id: { type: 'string', format: 'uuid' }, effectiveFrom: { type: 'string', format: 'date' },
        normalStart: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        normalEnd: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        extraEnd: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        normalRateCents: { type: 'integer', minimum: 0 }, extraRateCents: { type: 'integer', minimum: 0 }, specialRateCents: { type: 'integer', minimum: 0 },
        lunchMinutes: { type: 'integer', minimum: 0, maximum: 1440 }, dinnerMinutes: { type: 'integer', minimum: 0, maximum: 1440 }
      }
    },
    EntryCalculation: {
      description: 'The priced result of one visit: the VisitResult buckets plus whether the visit fell inside the included quota (its amount is then forced to zero), the schedule that priced it (null when no schedule was needed: absences, and the tolerated no-schedule cases of included or unbilled visits), whether the date counted as a holiday, and the raw worked minutes before meal deductions.',
      type: 'object',
      required: ['normalMinutes', 'extraMinutes', 'specialMinutes', 'totalMinutes', 'amountCents', 'included', 'schedule', 'holiday', 'workedMinutes'],
      properties: {
        normalMinutes: { type: 'integer', minimum: 0 }, extraMinutes: { type: 'integer', minimum: 0 },
        specialMinutes: { type: 'integer', minimum: 0 }, totalMinutes: { type: 'integer', minimum: 0 },
        amountCents: { type: 'integer', minimum: 0 },
        included: { type: 'boolean' },
        schedule: { oneOf: [{ $ref: '#/components/schemas/AppliedRateSchedule' }, { type: 'null' }] },
        holiday: { type: 'boolean' }, workedMinutes: { type: 'integer', minimum: 0 }
      }
    },
    MonthBand: {
      description: 'One time band of a month breakdown. rateCents is the single rate applied in the band, or null when no visit used the band or more than one schedule priced it (then mixedRates is present and true). Band amounts are rounded once per month and are a reference: the month totals and the per-visit amounts are authoritative.',
      type: 'object',
      required: ['minutes', 'rateCents', 'amountCents'],
      properties: {
        minutes: { type: 'integer', minimum: 0 },
        rateCents: { type: ['integer', 'null'], minimum: 0 },
        mixedRates: { type: 'boolean' },
        amountCents: { type: 'integer', minimum: 0 }
      }
    },
    MonthVisit: {
      description: 'One calculated visit inside a month summary: the entry identity and times plus its full EntryCalculation.',
      allOf: [
        { $ref: '#/components/schemas/EntryCalculation' },
        { type: 'object', required: ['id', 'date', 'start', 'end', 'attendance'], properties: { id: { type: 'string', format: 'uuid' }, date: { type: 'string', format: 'date' }, start: { type: ['string', 'null'] }, end: { type: ['string', 'null'] }, attendance: { $ref: '#/components/schemas/AttendanceType' } } }
      ]
    },
    MonthPart: {
      type: 'object',
      required: ['id', 'entryId', 'equipmentId', 'name', 'costCents'],
      properties: {
        id: { type: 'string', format: 'uuid' }, entryId: { type: 'string', format: 'uuid' }, equipmentId: { type: 'string', format: 'uuid' },
        name: { type: 'string' }, costCents: { type: 'integer', minimum: 0 }
      }
    },
    MonthBreakdown: {
      type: 'object',
      required: ['modality', 'retainerFeeCents', 'includedVisits', 'includedUsed', 'workedMinutes', 'excessVisits', 'rounding', 'bands', 'visits'],
      properties: {
        modality: { type: 'string', enum: ['HOURLY_FROM_FIRST_VISIT', 'RETAINER_WITH_INCLUDED_VISITS', 'FIXED_MONTHLY'] },
        retainerFeeCents: { type: 'integer', minimum: 0 },
        fixedFeeCents: { type: 'integer', minimum: 0, description: 'Present only for FIXED_MONTHLY contracts' },
        includedVisits: { type: 'integer', minimum: 0 }, includedUsed: { type: 'integer', minimum: 0 },
        workedMinutes: { type: 'integer', minimum: 0 }, excessVisits: { type: 'integer', minimum: 0 },
        rounding: { const: 'per-visit-half-up' },
        bands: { type: 'object', required: ['normal', 'extra', 'special'], properties: { normal: { $ref: '#/components/schemas/MonthBand' }, extra: { $ref: '#/components/schemas/MonthBand' }, special: { $ref: '#/components/schemas/MonthBand' } } },
        visits: { type: 'array', items: { $ref: '#/components/schemas/MonthVisit' } }
      }
    },
    MonthSummary: {
      description: 'The priced month of one contract, live while its closing is a draft (or absent) and frozen in the closing snapshot once it leaves DRAFT. state is the current closing state; hasClosing distinguishes a real draft from a month with no closing at all, which is a preview and never a draft. The month summary route adds clientName.',
      type: 'object',
      required: ['contractId', 'month', 'state', 'hasClosing', 'entries', 'parts', 'partsTotalCents', 'totals', 'breakdown'],
      properties: {
        contractId: { type: 'string', format: 'uuid' },
        month: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' },
        state: { type: 'string', enum: ['DRAFT', 'SENT', 'BILLED', 'PAID'] },
        hasClosing: { type: 'boolean' },
        clientName: { type: ['string', 'null'], description: 'Only on GET /api/contracts/{id}/months/{month}/summary' },
        entries: { type: 'array', items: { $ref: '#/components/schemas/MonthVisit' } },
        parts: { type: 'array', items: { $ref: '#/components/schemas/MonthPart' } },
        partsTotalCents: { type: 'integer', minimum: 0 },
        totals: { $ref: '#/components/schemas/VisitResult' },
        breakdown: { $ref: '#/components/schemas/MonthBreakdown' }
      }
    },
    ClosingView: {
      description: 'A monthly closing as the list and detail reads return it: the MonthlyClosing identity and state plus the frozen-total comparison and the invoice and current-payment denormalizations. differenceCents is invoiceTotalCents minus the frozen assessed total; paidAt, payerCnpj, pixReference and paidAmountCents are only meaningful while the closing is PAID and are null otherwise.',
      type: 'object',
      required: ['id', 'contractId', 'month', 'state', 'lockedAt', 'reopenedReason', 'invoiceNumber', 'invoiceTotalCents', 'invoiceIssuedAt', 'dueDate', 'differenceCents', 'matchesTotal', 'paidAt', 'payerCnpj', 'pixReference', 'paidAmountCents'],
      properties: {
        id: { type: 'string', format: 'uuid' }, contractId: { type: 'string', format: 'uuid' },
        month: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' },
        state: { type: 'string', enum: ['DRAFT', 'SENT', 'BILLED', 'PAID'] },
        lockedAt: { type: ['string', 'null'], format: 'date-time' },
        reopenedReason: { type: ['string', 'null'] },
        invoiceNumber: { type: ['string', 'null'] },
        invoiceTotalCents: { type: ['integer', 'null'], minimum: 0 },
        invoiceIssuedAt: { type: ['string', 'null'], format: 'date' },
        dueDate: { type: ['string', 'null'], format: 'date' },
        differenceCents: { type: ['integer', 'null'] },
        matchesTotal: { type: ['boolean', 'null'] },
        paidAt: { type: ['string', 'null'], format: 'date-time' },
        payerCnpj: { type: ['string', 'null'] },
        pixReference: { type: ['string', 'null'] },
        paidAmountCents: { type: ['integer', 'null'], minimum: 0 }
      }
    },
    ClosingEvent: {
      type: 'object',
      required: ['action', 'fromState', 'toState', 'reason', 'createdAt', 'actorId', 'actorName', 'clientOrigin'],
      properties: {
        action: { type: 'string', enum: ['CREATE', 'TRANSITION', 'PAYMENT', 'REOPEN', 'INVOICE_REGISTERED', 'INVOICE_CORRECTED'] },
        fromState: { type: ['string', 'null'], enum: ['DRAFT', 'SENT', 'BILLED', 'PAID', null] },
        toState: { type: ['string', 'null'], enum: ['DRAFT', 'SENT', 'BILLED', 'PAID', null] },
        reason: { type: ['string', 'null'] },
        createdAt: { type: 'string', format: 'date-time' },
        actorId: { type: ['string', 'null'], format: 'uuid' },
        actorName: { type: ['string', 'null'] },
        clientOrigin: { type: ['string', 'null'], enum: ['web', 'android', null], description: 'Application whose session wrote the event. Null on events recorded before the origin was tracked.' }
      }
    },
    ClosingDetail: {
      description: 'A closing with its durable payment history in append order, the pending legacy capture preview when one exists, and its event trail.',
      allOf: [
        { $ref: '#/components/schemas/ClosingView' },
        { type: 'object', required: ['payments', 'previousPaymentId', 'paymentHistoryStatus', 'pendingPaymentId', 'pendingPayment', 'events'], properties: {
          payments: { type: 'array', items: { $ref: '#/components/schemas/ClosingPayment' } },
          previousPaymentId: { type: ['string', 'null'], format: 'uuid', description: 'Id of the latest appended history entry; a new payment must echo it as previousPaymentId' },
          paymentHistoryStatus: { type: 'string', enum: ['ok', 'pending_capture', 'reservation_conflict'] },
          pendingPaymentId: { type: ['string', 'null'], format: 'uuid' },
          pendingPayment: { oneOf: [{ $ref: '#/components/schemas/ClosingPayment' }, { type: 'null' }] },
          events: { type: 'array', items: { $ref: '#/components/schemas/ClosingEvent' } }
        } }
      ]
    },
    HistoryRow: {
      description: 'One row of the closing history archive. calculatedTotalCents and totalMinutes come from the frozen snapshot and are null for drafts; internalPdfAvailable is true exactly when a frozen total exists. parts itemizes the frozen snapshot parts, each crossed with the date of the visit it was changed in (null when the snapshot cannot resolve it); drafts and rows without a snapshot answer an empty list.',
      type: 'object',
      required: ['contractId', 'clientId', 'clientName', 'clientCnpj', 'contractType', 'billingMode', 'month', 'closingId', 'state', 'calculatedTotalCents', 'totalMinutes', 'invoiceNumber', 'invoiceTotalCents', 'invoiceIssuedAt', 'dueDate', 'paymentStatus', 'paidAt', 'pixReference', 'internalPdfAvailable', 'parts'],
      properties: {
        contractId: { type: 'string', format: 'uuid' }, clientId: { type: 'string', format: 'uuid' },
        clientName: { type: 'string' }, clientCnpj: { type: ['string', 'null'] },
        contractType: { type: 'string', enum: ['VARIABLE', 'FIXED_MONTHLY'] }, billingMode: { $ref: '#/components/schemas/BillingMode' },
        month: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' },
        closingId: { type: 'string', format: 'uuid' },
        state: { type: 'string', enum: ['DRAFT', 'SENT', 'BILLED', 'PAID'] },
        calculatedTotalCents: { type: ['integer', 'null'], minimum: 0 },
        totalMinutes: { type: ['integer', 'null'], minimum: 0 },
        invoiceNumber: { type: ['string', 'null'] },
        invoiceTotalCents: { type: ['integer', 'null'], minimum: 0 },
        invoiceIssuedAt: { type: ['string', 'null'], format: 'date' },
        dueDate: { type: ['string', 'null'], format: 'date' },
        paymentStatus: { type: 'string', enum: ['pending', 'paid'] },
        paidAt: { type: ['string', 'null'], format: 'date-time' },
        pixReference: { type: ['string', 'null'] },
        internalPdfAvailable: { type: 'boolean' },
        parts: { type: 'array', items: { type: 'object', required: ['name', 'costCents', 'date'], properties: { name: { type: 'string' }, costCents: { type: ['integer', 'null'], minimum: 0 }, date: { type: ['string', 'null'], format: 'date' } } } }
      }
    },
    NotificationItem: {
      description: 'One open notification-center condition, derived from frozen closing data. A refresh resolves conditions that no longer hold and never revives a dismissed one.',
      type: 'object',
      required: ['id', 'key', 'rule', 'severity', 'closingId', 'contractId', 'clientId', 'month', 'title', 'message', 'createdAt', 'dismissedAt'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        key: { type: 'string', description: 'Stable identity of the condition (rule plus entity), unique across refreshes' },
        rule: { type: 'string', enum: ['overdue_payment', 'payment_due_soon', 'missing_closing', 'invoice_mismatch'] },
        severity: { type: 'string', enum: ['danger', 'warning'] },
        closingId: { type: ['string', 'null'], format: 'uuid' },
        contractId: { type: ['string', 'null'], format: 'uuid' },
        clientId: { type: ['string', 'null'], format: 'uuid' },
        month: { type: ['string', 'null'], pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' },
        title: { type: 'string' }, message: { type: 'string' },
        createdAt: { type: 'string', format: 'date-time' },
        dismissedAt: { type: ['string', 'null'], format: 'date-time' }
      }
    },
    InboxItem: {
      description: 'One delivery of the per-user notification mailbox (Fase 0.3). kind is the catalog event; level says how it may surface (alert may sound, reminder is a silent notification, info lives only in the center). clientOrigin records the application whose action generated the fact when the fact itself knows it (web | android), and is null for server-derived conditions.',
      type: 'object',
      required: ['id', 'kind', 'level', 'title', 'message', 'closingId', 'contractId', 'clientId', 'month', 'clientOrigin', 'createdAt', 'readAt'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        kind: { type: 'string', enum: ['missing_closing', 'overdue_payment', 'payment_due_soon', 'invoice_below_total', 'closing_sent_aging', 'closing_billed', 'payment_registered', 'rate_schedule_created', 'session_started', 'missing_rate_schedule', 'month_summary'] },
        level: { type: 'string', enum: ['alert', 'reminder', 'info'] },
        closingId: { type: ['string', 'null'], format: 'uuid' },
        contractId: { type: ['string', 'null'], format: 'uuid' },
        clientId: { type: ['string', 'null'], format: 'uuid' },
        month: { type: ['string', 'null'], pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' },
        clientOrigin: { type: ['string', 'null'], enum: ['web', 'android', null] },
        title: { type: 'string' }, message: { type: 'string' },
        createdAt: { type: 'string', format: 'date-time' },
        readAt: { type: ['string', 'null'], format: 'date-time' }
      }
    },
    InboxPage: {
      type: 'object',
      required: ['items', 'unreadCount'],
      properties: {
        items: { type: 'array', items: { $ref: '#/components/schemas/InboxItem' } },
        unreadCount: { type: 'integer', minimum: 0 }
      }
    },
    RadarItem: {
      type: 'object',
      required: ['code', 'clientId', 'contractId', 'month'],
      properties: {
        code: { type: 'string', enum: ['invoice_below_total', 'review_sent', 'review_billed', 'complete_invoice', 'review_draft', 'rate_expiring'] },
        clientId: { type: 'string', format: 'uuid' }, contractId: { type: 'string', format: 'uuid' },
        month: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' },
        until: { type: 'string', format: 'date', description: 'Only on rate_expiring items: the last day the expiring schedule covers' }
      }
    },
    OperationalRadar: {
      description: 'The operational radar projection: navigation identifiers only, never amounts or customer identities. The three-item limit is deliberate; total carries the full pendency count so the panel can say how many it is not listing.',
      type: 'object',
      required: ['items', 'total'],
      properties: {
        items: { type: 'array', maxItems: 3, items: { $ref: '#/components/schemas/RadarItem' } },
        total: { type: 'integer', minimum: 0 }
      }
    },
    PartView: {
      description: 'A stored part (peça). photos is the count of its before/after photos; version is the optimistic-concurrency revision an update may pin.',
      type: 'object',
      required: ['id', 'entryId', 'clientId', 'equipmentId', 'name', 'costCents', 'notes', 'createdAt', 'updatedAt', 'version', 'photos'],
      properties: {
        id: { type: 'string', format: 'uuid' }, entryId: { type: 'string', format: 'uuid' },
        clientId: { type: 'string', format: 'uuid' }, equipmentId: { type: 'string', format: 'uuid' },
        name: { type: 'string' }, costCents: { type: 'integer', minimum: 0 },
        notes: { type: ['string', 'null'] },
        createdAt: { type: 'string', format: 'date-time' }, updatedAt: { type: 'string', format: 'date-time' },
        version: { type: 'integer', minimum: 0 },
        photos: { type: 'integer', minimum: 0 }
      }
    },
    PartPhotoRef: {
      type: 'object',
      required: ['id', 'kind'],
      properties: { id: { type: 'string', format: 'uuid' }, kind: { type: 'string', enum: ['BEFORE', 'AFTER'] } }
    },
    EquipmentPartView: {
      description: 'A part as listed under its equipment: the PartView fields plus the entry date and contract, and photos as the photo references instead of the count.',
      type: 'object',
      required: ['id', 'entryId', 'clientId', 'equipmentId', 'name', 'costCents', 'notes', 'createdAt', 'updatedAt', 'version', 'photos', 'entryDate', 'contractId'],
      properties: {
        id: { type: 'string', format: 'uuid' }, entryId: { type: 'string', format: 'uuid' },
        clientId: { type: 'string', format: 'uuid' }, equipmentId: { type: 'string', format: 'uuid' },
        name: { type: 'string' }, costCents: { type: 'integer', minimum: 0 },
        notes: { type: ['string', 'null'] },
        createdAt: { type: 'string', format: 'date-time' }, updatedAt: { type: 'string', format: 'date-time' },
        version: { type: 'integer', minimum: 0 },
        photos: { type: 'array', items: { $ref: '#/components/schemas/PartPhotoRef' } },
        entryDate: { type: 'string', format: 'date' },
        contractId: { type: 'string', format: 'uuid' }
      }
    },
    PartPhoto: {
      type: 'object',
      required: ['id', 'kind', 'contentType', 'sizeBytes', 'createdAt'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        kind: { type: 'string', enum: ['BEFORE', 'AFTER'] },
        contentType: { type: 'string', enum: ['image/jpeg', 'image/png'] },
        sizeBytes: { type: 'integer', minimum: 1 },
        createdAt: { type: 'string', format: 'date-time' }
      }
    },
    TrashedClient: {
      type: 'object',
      required: ['id', 'name', 'deletedAt', 'deletedByName'],
      properties: {
        id: { type: 'string', format: 'uuid' }, name: { type: 'string' },
        deletedAt: { type: 'string', format: 'date-time' },
        deletedByName: { type: ['string', 'null'] }
      }
    },
    TrashedContract: {
      description: 'A trashed contract as GET /api/contracts/trash returns it, including the id of the operator who trashed it.',
      type: 'object',
      required: ['id', 'clientId', 'clientName', 'billingMode', 'includedVisits', 'retainerFeeCents', 'deletedAt', 'deletedBy', 'deletedByName'],
      properties: {
        id: { type: 'string', format: 'uuid' }, clientId: { type: 'string', format: 'uuid' }, clientName: { type: 'string' },
        billingMode: { $ref: '#/components/schemas/BillingMode' },
        includedVisits: { type: 'integer', minimum: 0 }, retainerFeeCents: { type: 'integer', minimum: 0 },
        deletedAt: { type: 'string', format: 'date-time' },
        deletedBy: { type: ['string', 'null'], format: 'uuid' },
        deletedByName: { type: ['string', 'null'] }
      }
    },
    TrashContractItem: {
      description: 'A trashed contract inside the combined trash read; clientTrashed marks contracts whose client is also in the trash.',
      type: 'object',
      required: ['id', 'clientId', 'clientName', 'billingMode', 'includedVisits', 'retainerFeeCents', 'deletedAt', 'deletedByName', 'clientTrashed'],
      properties: {
        id: { type: 'string', format: 'uuid' }, clientId: { type: 'string', format: 'uuid' }, clientName: { type: 'string' },
        billingMode: { $ref: '#/components/schemas/BillingMode' },
        includedVisits: { type: 'integer', minimum: 0 }, retainerFeeCents: { type: 'integer', minimum: 0 },
        deletedAt: { type: 'string', format: 'date-time' },
        deletedByName: { type: ['string', 'null'] },
        clientTrashed: { type: 'boolean' }
      }
    },
    TrashSummary: {
      type: 'object',
      required: ['clients', 'contracts'],
      properties: {
        clients: { type: 'array', items: { $ref: '#/components/schemas/TrashedClient' } },
        contracts: { type: 'array', items: { $ref: '#/components/schemas/TrashContractItem' } }
      }
    },
    AuditEvent: {
      description: 'One row of the audit trail. actor is the operator name, null when the actor account no longer resolves.',
      type: 'object',
      required: ['id', 'entity', 'entityId', 'action', 'actor', 'createdAt'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        entity: { type: 'string' }, entityId: { type: 'string' }, action: { type: 'string' },
        actor: { type: ['string', 'null'] },
        createdAt: { type: 'string', format: 'date-time' }
      }
    },
    PurgeResult: {
      type: 'object',
      required: ['removed', 'backup'],
      properties: {
        removed: { type: 'object', required: ['clients', 'contracts'], properties: { clients: { type: 'integer', minimum: 0 }, contracts: { type: 'integer', minimum: 0 } } },
        backup: { type: ['string', 'null'], description: 'Path of the safety backup taken immediately before the purge; null when nothing was removed' }
      }
    },
    CnpjConflict: {
      description: 'One normalized CNPJ shared by more than one active client, with the clients that hold it.',
      type: 'object',
      required: ['cnpj', 'clients'],
      properties: {
        cnpj: { type: 'string', description: 'The shared CNPJ in normalized form (14 positions, no punctuation)' },
        clients: { type: 'array', minItems: 2, items: { $ref: '#/components/schemas/Client' } }
      }
    },
    AppLatestRelease: {
      description: 'The Android release announcement of GET /api/app/latest-release (Fase 0.4, planificación §12). Every field is null while no release is announced. When a release is announced, notes always carries the pt-BR release notes written at deployment time — a version without notes is never announced — and minSupportedVersionCode stays null unless a deployment sets it on purpose: the minimum-version mechanism exists but is disabled by default, and no server behavior depends on it.',
      type: 'object',
      required: ['versionName', 'versionCode', 'downloadUrl', 'apkSizeBytes', 'sha256', 'publishedAt', 'notes', 'minSupportedVersionCode'],
      properties: {
        versionName: { type: ['string', 'null'] },
        versionCode: { type: ['integer', 'null'], minimum: 1 },
        downloadUrl: { type: ['string', 'null'], description: 'Path of the APK download on this same server' },
        apkSizeBytes: { type: ['integer', 'null'], minimum: 0 },
        sha256: { type: ['string', 'null'], pattern: '^[a-f0-9]{64}$', description: 'SHA-256 of the APK file, lowercase hex' },
        publishedAt: { type: ['string', 'null'], format: 'date-time' },
        notes: { type: ['string', 'null'], description: 'Release notes in pt-BR, written for the operator' },
        minSupportedVersionCode: { type: ['integer', 'null'], minimum: 1, description: 'Disabled by default (null). Only a deliberate future decision sets it; the server never blocks a client over it' }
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
