// The daily review's mail path: one POST to the n8n workflow that owns the Gmail connection.
//
// Why this route rather than the SMTP client beside it: the only mailbox this repository is already authorised to send
// from is the Gmail account bound to the n8n instance as the `Gmail OAuth2 API` credential, and that credential lives in
// n8n, not on the host. So the host builds the PDF and posts it - base64 plus its own SHA-256 - to a webhook whose
// workflow attaches the bytes and sends them. Nothing here holds a mail credential, and the two secrets the route needs
// (the webhook path and the shared token) are read from a file outside the repository, never from it.
//
// It refuses rather than guesses: no webhook, no token or no PDF is a stated refusal before a socket is opened, and the
// keys it wants are named. A token is never written to a log or an error - only whether one was supplied.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const REQUIRED_KEYS = ["webhook", "token"];

// The retry ladder: three further attempts after the first, spread over about a minute, because a webhook that answers
// 502 from the n8n edge is usually answered by a second attempt. Only a transport failure, 429 or a 5xx is retried; a 4xx
// is the workflow saying no and is not.
//
// A retry after a send is ambiguous by nature - the POST may have arrived and only the answer have been lost - so the
// workflow, not this ladder, is what makes it safe: it records the slot it delivered in its own static data and answers a
// repeated slot with the message it already sent (`duplicate: true`, same message id) instead of sending again. Measured
// on 2026-12-01: a POST whose answer was dropped, retried five seconds later, produced one mail and a duplicate answer,
// and a third POST a moment after that named the same message again.
const RETRY_DELAYS_MS = [5000, 15000, 45000];

function readConfig(env = process.env) {
  const read = name => {
    const value = env[name];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  return {
    webhook: read("TRADE_REVIEW_N8N_WEBHOOK"),
    token: read("TRADE_REVIEW_N8N_TOKEN"),
    // The workflow holds the recipient; this is only what the host states on the message it posts, so the log line can
    // say where the review went without the recipient having to live in the repository.
    to: read("TRADE_REVIEW_MAIL_TO")
  };
}

function describeConfig(config = {}) {
  const missing = REQUIRED_KEYS.filter(key => typeof config[key] !== "string" || !config[key].trim());
  return {
    ok: missing.length === 0,
    missing,
    transport: "n8n",
    webhook: config.webhook ? config.webhook.replace(/^(https?:\/\/[^/]+)\/.*$/, "$1/…") : null,
    has_token: Boolean(config.token),
    to: config.to || null
  };
}


// The body the workflow reads. `send_key` is the duplicate-protection slot and defaults to the review day: the host
// writes its delivery marker against the same key, so the two sides name the same review. `pdf_sha256` and `pdf_bytes`
// are what make a delivery checkable after the fact - the workflow's execution record then names the exact bytes.
//
// `text` and `html` are two parts of one message: `text` is the fallback every client can read, `html` the body a client
// that reads HTML shows. The workflow hands `html` to its Gmail node's HTML field and keeps `text` as the plain
// alternative; a workflow that has not been updated yet reads `text` and carries on exactly as it did.
function buildPayload({ day, sendKey = null, subject, text, html = null, pdfPath, pdf = null, to = null } = {}) {
  const bytes = pdf || (pdfPath ? fs.readFileSync(pdfPath) : null);
  if (!bytes || !bytes.length) throw new Error("no PDF was supplied: a review is sent as an attachment or not at all.");
  if (!day) throw new Error("no review day was supplied: the message cannot say which day it covers.");
  const name = pdfPath ? path.basename(pdfPath) : `trade-review-${day}.pdf`;
  return {
    day,
    send_key: sendKey || day,
    subject: subject || `Trade review ${day}`,
    text: text || `Daily trade review for ${day}.`,
    // Null rather than absent where no HTML body was built, so the workflow can test the field it expects.
    html: html || null,
    to,
    pdf_name: name,
    pdf_sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    pdf_bytes: bytes.length,
    pdf_base64: Buffer.from(bytes).toString("base64")
  };
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));


// One POST, answered by the workflow's own `ok:true` plus the message id Gmail returned. The host writes its delivery
// marker only on that answer, so an answer without it is a refusal rather than a delivery.
async function send({ config, payload, log = () => {}, fetchImpl = globalThis.fetch, delays = RETRY_DELAYS_MS, sleepImpl = sleep } = {}) {
  const report = describeConfig(config);
  if (!report.ok) {
    const names = report.missing.map(key => (key === "webhook" ? "TRADE_REVIEW_N8N_WEBHOOK" : "TRADE_REVIEW_N8N_TOKEN"));
    throw new Error(`the n8n mail route is not configured: ${names.join(", ")} was not supplied.`);
  }
  if (typeof fetchImpl !== "function") throw new Error("this Node build has no fetch, so the review cannot be posted to n8n.");
  const body = JSON.stringify(payload);
  const attempts = delays.length + 1;
  let last = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let response = null;
    try {
      response = await fetchImpl(config.webhook, {
        method: "POST",
        headers: { "content-type": "application/json", "x-review-token": config.token },
        body
      });
    } catch (error) {
      last = { retry: true, reason: `the request did not complete: ${error && error.message ? error.message : error}` };
      log(`n8n attempt ${attempt}/${attempts} failed: ${last.reason}`);
    }
    if (response) {
      const text = await response.text().catch(() => "");
      if (response.ok) {
        let answer = null;
        try {
          answer = JSON.parse(text);
        } catch {
          answer = null;
        }
        if (!answer || answer.ok !== true) {
          // A 200 that does not carry ok:true is the workflow answering something else: refused rather than reported
          // as delivered, because the host's marker must never be written on an answer that did not say it sent.
          throw new Error(`n8n answered ${response.status} without ok:true${text ? `: ${text.slice(0, 200)}` : ""}`);
        }
        // A slot the workflow had already delivered is not a send: the review is out, once, and the answer names the
        // message that carried it. It is still ok:true, so the host records the day as delivered and stops.
        const duplicate = answer.duplicate === true;
        // The bytes the workflow attached, stated by the workflow itself. On a send it must be this building's exact
        // PDF: anything else means the attachment is not the review that was just built, which is worse than a failure.
        const attached = answer.attachment_sha256 || null;
        if (!duplicate && attached && attached !== payload.pdf_sha256) {
          throw new Error(
            `n8n attached a different file: it states sha256 ${String(attached).slice(0, 12)}… but this review is ${payload.pdf_sha256.slice(0, 12)}…, so nothing is recorded as delivered`
          );
        }
        return {
          sent: !duplicate,
          duplicate,
          transport: "n8n",
          status: response.status,
          message_id: answer.message_id || null,
          delivered_at_utc: answer.delivered_at_utc || null,
          send_key: answer.send_key || payload.send_key,
          recipients: [answer.sent_to || payload.to || config.to].filter(Boolean),
          attachment: answer.attachment || payload.pdf_name,
          attachment_verified: Boolean(attached) && !duplicate,
          pdf_sha256: payload.pdf_sha256,
          pdf_bytes: payload.pdf_bytes,
          attempts: attempt
        };
      }
      // A 4xx is the workflow refusing this review (a wrong token, a body it cannot read, a day already sent). It is
      // reported at once and not retried: a refusal repeated is still a refusal, and a retried refusal can only deliver
      // the same review twice if the first attempt had in fact been carried out.
      const retry = response.status === 429 || response.status >= 500;
      last = { retry, reason: `HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ""}` };
      log(`n8n attempt ${attempt}/${attempts} answered ${last.reason}${retry ? "" : " (not retried: the workflow refused this review)"}`);
      if (!retry) throw new Error(`n8n refused the review: ${last.reason}`);
    }
    if (attempt < attempts) await sleepImpl(delays[attempt - 1]);
  }
  throw new Error(`the review was not delivered after ${attempts} attempts: ${last ? last.reason : "no answer"}`);
}

module.exports = { RETRY_DELAYS_MS, REQUIRED_KEYS, readConfig, describeConfig, buildPayload, send };
