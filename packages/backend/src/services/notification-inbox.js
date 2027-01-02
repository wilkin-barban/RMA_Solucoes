import { randomUUID } from 'node:crypto';
import { collectNotifications } from './notifications.js';
import { businessDate } from './business-date.js';

// Fase 0.3: the per-user notification mailbox (the future Android notification center, and the
// record the panel will also be able to read). It lives BESIDE the web radar, not inside it:
// the existing `notifications` table is a materialization of current conditions — global, not
// per user, resolved when the condition stops holding and dismissed from the panel. Bolting
// per-user read state onto it would change what the web list means. The mailbox is the
// opposite shape: one delivery per user and fact, keyed by a unique source_key, with its own
// read/unread lifecycle, and it keeps history after the condition resolves.
//
// Generation is a sweep over facts the server already knows, run when the mailbox is listed,
// when the web conditions are refreshed and after a closing changes state, plus two point
// hooks for facts that leave no durable trace (a new session, a refused chargeable save).
// Every insert is ON CONFLICT DO NOTHING on (user_id, source_key): re-running the sweep, from
// any origin, never duplicates a notice. Facts generated from the web reach the mailbox
// exactly like facts generated from Android (decisión 7A): the sweep reads server facts,
// not the application that caused them; where the fact itself records its origin (closing
// events, sessions), the notice carries it as client_origin.
//
// Event-derived notices (closing transitions, extra rate schedules, month summaries) are
// only generated for facts from the last EVENT_WINDOW_DAYS: without the window, the first
// sweep after this feature ships would flood the mailbox with the whole pre-mailbox history.
// Radar conditions are current by definition and are always mirrored while they hold.
export const SENT_AGING_DAYS = 7;
export const EVENT_WINDOW_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
const brl = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(cents ?? 0) / 100);
const monthLabel = month => `${String(month).slice(5, 7)}/${String(month).slice(0, 4)}`;
const dateBR = iso => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '';

const insertNotice = (db, notice) => db.prepare(
  `INSERT INTO user_notifications (id, user_id, source_key, kind, level, title, message, closing_id, contract_id, client_id, month, client_origin, correlation_id, created_at)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
   ON CONFLICT(user_id, source_key) DO NOTHING`
).run(randomUUID(), notice.userId, notice.sourceKey, notice.kind, notice.level, notice.title, notice.message,
  notice.closingId ?? null, notice.contractId ?? null, notice.clientId ?? null, notice.month ?? null,
  notice.clientOrigin ?? null, notice.correlationId ?? null, notice.createdAt);

// The facts the mailbox is derived from. Pure reads plus the condition collector the web
// radar already uses, so both surfaces describe the same reality.
function collectInboxFacts(db, now) {
  const facts = [];
  const windowStart = new Date(now.getTime() - EVENT_WINDOW_DAYS * DAY_MS).toISOString();

  // 1) Current radar conditions. The invoice divergence is only a mailbox event when the
  // external invoice is BELOW the assessed total (money blocked); a larger invoice is the
  // official document and stays a web-radar warning, not a mobile alert.
  for (const item of collectNotifications(db, businessDate(now))) {
    // The sent-without-invoice condition is not mirrored: it is the normal intermediate state
    // of every closing (the invoice can only be registered once the closing is sent and
    // frozen), so mirroring it would record a delivery for each closing ever sent and keep it
    // as history even when the invoice arrives minutes later. The web radar carries the live
    // condition while it holds; the mailbox's durable counterpart for a closing that stays
    // unbilled is the closing_sent_aging fact below.
    if (item.rule === 'sent_without_invoice') continue;
    if (item.rule === 'invoice_mismatch') {
      const closing = db.prepare('SELECT invoice_total_cents, snapshot_json FROM monthly_closings WHERE id = ?').get(item.closingId);
      let frozen = null;
      try { const value = JSON.parse(closing?.snapshot_json)?.totals?.amountCents; frozen = Number.isSafeInteger(value) && value >= 0 ? value : null; } catch { frozen = null; }
      if (frozen == null || closing?.invoice_total_cents == null || closing.invoice_total_cents >= frozen) continue;
      facts.push({
        kind: 'invoice_below_total', level: 'alert', sourceKey: `closing:${item.closingId}:invoice-below`,
        title: 'Fatura externa abaixo do total apurado', message: item.message,
        closingId: item.closingId, contractId: item.contractId, clientId: item.clientId, month: item.month,
        createdAt: now.toISOString()
      });
      continue;
    }
    const level = 'reminder';
    facts.push({
      kind: item.rule, level, sourceKey: `cond:${item.key}`,
      title: item.title, message: item.message,
      closingId: item.closingId, contractId: item.contractId, clientId: item.clientId, month: item.month,
      createdAt: now.toISOString()
    });
  }

  // 2) Closing transitions the catalog cares about, from the durable event trail.
  const events = db.prepare(
    `SELECT e.id, e.action, e.to_state, e.created_at, e.client_origin, e.correlation_id,
            c.id AS closing_id, c.month, c.contract_id, clients.id AS client_id, clients.name AS client_name
     FROM closing_events e
     JOIN monthly_closings c ON c.id = e.closing_id
     JOIN contracts t ON t.id = c.contract_id
     JOIN clients ON clients.id = t.client_id
     WHERE e.created_at >= ?
       AND ((e.action = 'TRANSITION' AND e.to_state = 'BILLED') OR (e.action = 'PAYMENT' AND e.to_state = 'PAID'))`
  ).all(windowStart);
  for (const event of events) {
    const billed = event.to_state === 'BILLED';
    facts.push({
      kind: billed ? 'closing_billed' : 'payment_registered', level: 'info', sourceKey: `event:${event.id}`,
      title: billed ? 'Fechamento faturado' : 'Pagamento registrado',
      message: `${event.client_name} · o fechamento de ${monthLabel(event.month)} foi ${billed ? 'faturado' : 'pago'}.`,
      closingId: event.closing_id, contractId: event.contract_id, clientId: event.client_id, month: event.month,
      clientOrigin: event.client_origin ?? null, correlationId: event.correlation_id ?? null,
      createdAt: event.created_at
    });
  }

  // 3) A closing sent long ago and still not billed: the "por faturar" reminder. The notice
  // is generated when the condition first holds at sweep time; if the closing later moves
  // on, the notice stays as mailbox history, like every other delivery.
  const sent = db.prepare(
    `SELECT c.id, c.month, c.contract_id, clients.id AS client_id, clients.name AS client_name,
            (SELECT MAX(e.created_at) FROM closing_events e WHERE e.closing_id = c.id AND e.to_state = 'SENT') AS sent_at,
            (SELECT e.client_origin FROM closing_events e WHERE e.closing_id = c.id AND e.to_state = 'SENT' ORDER BY e.created_at DESC, e.rowid DESC LIMIT 1) AS client_origin
     FROM monthly_closings c
     JOIN contracts t ON t.id = c.contract_id
     JOIN clients ON clients.id = t.client_id
     WHERE c.state = 'SENT'`
  ).all();
  for (const row of sent) {
    if (!row.sent_at || now.getTime() - Date.parse(row.sent_at) <= SENT_AGING_DAYS * DAY_MS) continue;
    facts.push({
      kind: 'closing_sent_aging', level: 'reminder', sourceKey: `closing:${row.id}:sent-aging`,
      title: 'Fechamento enviado aguardando fatura',
      message: `${row.client_name} · o fechamento de ${monthLabel(row.month)} foi enviado há mais de ${SENT_AGING_DAYS} dias e ainda não foi faturado.`,
      closingId: row.id, contractId: row.contract_id, clientId: row.client_id, month: row.month,
      clientOrigin: row.client_origin ?? null, createdAt: now.toISOString()
    });
  }

  // 4) A month whose closings are all paid earns one summary notice, stamped at its last
  // payment and only while that payment is inside the event window.
  const closings = db.prepare('SELECT id, month, state, snapshot_json FROM monthly_closings').all();
  const byMonth = new Map();
  for (const row of closings) {
    if (row.state === 'DRAFT') continue;
    const list = byMonth.get(row.month) ?? [];
    list.push(row);
    byMonth.set(row.month, list);
  }
  for (const [month, rows] of byMonth) {
    if (!rows.every(row => row.state === 'PAID')) continue;
    const lastPayment = db.prepare(
      `SELECT MAX(e.created_at) AS at FROM closing_events e WHERE e.action = 'PAYMENT' AND e.to_state = 'PAID'
       AND e.closing_id IN (${rows.map(() => '?').join(',')})`
    ).get(...rows.map(row => row.id))?.at;
    if (!lastPayment || lastPayment < windowStart) continue;
    let total = 0, complete = true;
    for (const row of rows) {
      try { const value = JSON.parse(row.snapshot_json)?.totals?.amountCents; if (!Number.isSafeInteger(value) || value < 0) { complete = false; break; } total += value; }
      catch { complete = false; break; }
    }
    if (!complete) continue;
    facts.push({
      kind: 'month_summary', level: 'info', sourceKey: `month-summary:${month}`,
      title: 'Resumo do mês fechado',
      message: `Todos os fechamentos de ${monthLabel(month)} foram pagos, somando ${brl(total)}.`,
      month, createdAt: lastPayment
    });
  }

  // 5) Every rate schedule beyond a contract's first is a tariff change worth knowing
  // about (a new vigência, with the chaining the server applied). The first schedule is
  // the contract's birth, not news.
  const schedules = db.prepare(
    `SELECT r.id, r.contract_id, r.effective_from, r.created_at, clients.name AS client_name, t.client_id
     FROM rate_schedules r
     JOIN contracts t ON t.id = r.contract_id
     JOIN clients ON clients.id = t.client_id
     ORDER BY r.contract_id, r.effective_from, r.created_at, r.id`
  ).all();
  const seenContracts = new Set();
  for (const row of schedules) {
    if (!seenContracts.has(row.contract_id)) { seenContracts.add(row.contract_id); continue; }
    if (row.created_at < windowStart) continue;
    facts.push({
      kind: 'rate_schedule_created', level: 'info', sourceKey: `rate-schedule:${row.id}`,
      title: 'Nova vigência cadastrada',
      message: `${row.client_name} · uma nova vigência de tarifas vale a partir de ${dateBR(row.effective_from)}.`,
      contractId: row.contract_id, clientId: row.client_id,
      createdAt: row.created_at
    });
  }

  return facts;
}

// Delivers every current fact to every user exactly once. Returns how many notices were
// newly created across all users.
export function syncNotificationInbox(db, now = new Date()) {
  const users = db.prepare('SELECT id FROM users').all();
  if (!users.length) return 0;
  const facts = collectInboxFacts(db, now);
  let created = 0;
  // Deliberately no wrapping transaction: each insert is idempotent on its own and the
  // sweep re-runs on every list and refresh, so a partially delivered sweep completes on
  // the next pass. This also keeps the request paths that trigger a sweep (closings)
  // free of a second write transaction, leaving their lock behavior untouched.
  for (const user of users) {
    for (const fact of facts) {
      created += insertNotice(db, { ...fact, userId: user.id }).changes;
    }
  }
  return created;
}

// A brand-new session is a security event for the mailbox (§4: one of the two that may
// sound). Sessions are born in exactly one place (issueTokens in auth.js); refresh rotation
// does not pass through it, so one login is one notice. Fully guarded: a mailbox failure
// must never break a login.
export function recordSessionNotice(db, { userId, sessionId, clientOrigin, deviceName }) {
  try {
    const origin = clientOrigin === 'android' ? 'android' : 'web';
    insertNotice(db, {
      userId, sourceKey: `session:${sessionId}`, kind: 'session_started', level: 'alert',
      title: 'Nova sessão iniciada',
      message: origin === 'android'
        ? `Acesso pelo Android${deviceName ? ` (${deviceName})` : ''} à conta. Se não foi você, revogue a sessão em Minha Conta.`
        : 'Acesso pela web à conta. Se não foi você, revogue a sessão em Minha Conta.',
      clientOrigin: origin, createdAt: new Date().toISOString()
    });
    return true;
  } catch { return false; }
}

// A chargeable save refused for lack of a covering vigência (PR #54) persists nothing, so
// no sweep can ever see it: the entries route reports the refusal here, once per contract
// and date, and the operator finds it in the mailbox even when it happened on the web.
// Fully guarded: recording the notice must never change the 409 the operator receives.
export function recordMissingScheduleNotice(db, { contractId, date, clientOrigin, correlationId }) {
  try {
    const contract = db.prepare(
      `SELECT t.client_id, clients.name AS client_name FROM contracts t JOIN clients ON clients.id = t.client_id WHERE t.id = ?`
    ).get(contractId);
    if (!contract) return false;
    const users = db.prepare('SELECT id FROM users').all();
    // Same no-transaction rule as the sweep: one idempotent insert per user.
    for (const user of users) {
      insertNotice(db, {
        userId: user.id, sourceKey: `missing-rate:${contractId}:${date}`, kind: 'missing_rate_schedule', level: 'info',
        title: 'Visita cobrada sem vigência',
        message: `${contract.client_name} · a visita cobrada de ${dateBR(date)} não foi salva: não há vigência que cubra essa data. Cadastre uma vigência em Parâmetros e tente novamente.`,
        contractId, clientId: contract.client_id, month: String(date).slice(0, 7),
        clientOrigin: clientOrigin ?? null, correlationId: correlationId ?? null,
        createdAt: new Date().toISOString()
      });
    }
    return true;
  } catch { return false; }
}

export function mapInboxItem(row) {
  return {
    id: row.id, kind: row.kind, level: row.level, title: row.title, message: row.message,
    closingId: row.closing_id ?? null, contractId: row.contract_id ?? null, clientId: row.client_id ?? null,
    month: row.month ?? null, clientOrigin: row.client_origin ?? null,
    createdAt: row.created_at, readAt: row.read_at ?? null
  };
}
