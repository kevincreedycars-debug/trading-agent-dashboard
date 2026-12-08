// A minimal SMTP client, in the standard library only.
//
// The daily trade review has to leave the machine at 21:00 Europe/London, and the alternative to this file was a
// dependency the repository does not have: `nodemailer` is not in package.json, and adding a mail library to a
// checkout that also runs a live trading loop is a supply-chain change nobody asked for. What the job needs is
// small and fixed - one message, one attachment, one relay, AUTH LOGIN or a plain unauthenticated relay - so it is
// written here against `node:net` and `node:tls` and nothing else.
//
// It refuses rather than guesses: no host, no port, no sender or no recipient is a stated refusal before a socket
// is opened, and every key it wants is named in the refusal. A credential is never written to a log or an error:
// the only thing that leaves this file about a password is whether one was supplied.
const net = require("node:net");
const tls = require("node:tls");

// What a caller has to supply for a message to be sendable, in the order a refusal names them. The password is
// last because a relay that accepts an unauthenticated connection is a real configuration rather than a mistake.
const REQUIRED_KEYS = ["host", "from", "to"];

function readConfig(env = process.env) {
  const read = name => {
    const value = env[name];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  const portRaw = read("TRADE_REVIEW_SMTP_PORT");
  const port = portRaw === null ? null : Number(portRaw);
  const secureRaw = read("TRADE_REVIEW_SMTP_SECURE");
  return {
    host: read("TRADE_REVIEW_SMTP_HOST"),
    port: Number.isFinite(port) && port > 0 ? port : portRaw === null ? null : Number.NaN,
    user: read("TRADE_REVIEW_SMTP_USER"),
    // The password is carried as it was given and never echoed: `hasPassword` is what a report may state.
    password: env.TRADE_REVIEW_SMTP_PASSWORD || null,
    from: read("TRADE_REVIEW_SMTP_FROM"),
    to: read("TRADE_REVIEW_MAIL_TO"),
    // `implicit` is TLS from the first byte (port 465 by convention), `starttls` upgrades a plain connection (587),
    // `none` is the plain relay a local mail agent exposes. Defaulted from the port when it is not stated.
    secure: secureRaw === null ? null : secureRaw.toLowerCase()
  };
}

// Which keys a configuration is missing, and what the resolved transport is. Kept separate from the send so a
// dry run and a report can state the same thing without opening a socket.
function describeConfig(config = {}) {
  const missing = REQUIRED_KEYS.filter(key => {
    const value = config[key];
    return typeof value !== "string" || !value.trim();
  });
  if (config.port !== null && config.port !== undefined && !(Number(config.port) > 0)) missing.push("port (as a number)");
  // A user without a password is half a credential: the relay would answer 535 after the message was assembled,
  // so it is refused here where the reason can be read.
  if (config.user && !config.password) missing.push("password (a user was supplied without one)");
  const explicit = typeof config.secure === "string" ? config.secure : null;
  const mode = explicit === "starttls" || explicit === "none" || explicit === "implicit"
    ? explicit
    : Number(config.port) === 465 ? "implicit" : "starttls";
  return {
    ok: missing.length === 0,
    missing,
    mode,
    port: Number(config.port) > 0 ? Number(config.port) : mode === "implicit" ? 465 : 25,
    authenticated: Boolean(config.user),
    has_password: Boolean(config.password),
    host: config.host || null,
    from: config.from || null,
    to: config.to || null
  };
}

// The address as SMTP wants it: the bare mailbox when the caller wrote one, `<name> <mailbox>` when they wrote a
// display name. Anything without an `@` is refused, because a message addressed to a word is not addressed to a
// person and a relay's rejection would arrive after the PDF was built.
function mailbox(value, label) {
  const raw = typeof value === "string" ? value.trim() : "";
  const match = raw.match(/<([^<>]+)>$/);
  const address = (match ? match[1] : raw).trim();
  if (!/^[^\s@]+@[^\s@]+$/.test(address)) {
    throw new Error(`${label} is not a mailbox address: ${raw ? `"${raw}"` : "(nothing supplied)"}.`);
  }
  return match ? raw : address;
}

function bareAddress(value) {
  const raw = String(value || "").trim();
  const match = raw.match(/<([^<>]+)>$/);
  return (match ? match[1] : raw).trim();
}


// The message a caller hands over: plain text, an HTML alternative where one is given, and one attachment, which is all
// the review needs. The headers are built here rather than by a template library so the same bytes can be written to a
// file for a dry run. A body with an HTML alternative is `multipart/alternative` inside `multipart/mixed`, in that order -
// text first, so a client that reads only text never falls back to an empty part - and the HTML is base64 encoded because
// its lines are longer than SMTP's 998-character limit.
function buildMessage({ from, to, subject, text, html = null, attachment = null, date = new Date(), messageId = null } = {}) {
  const sender = mailbox(from, "TRADE_REVIEW_SMTP_FROM");
  const recipients = String(to || "")
    .split(/[,;]/)
    .map(entry => entry.trim())
    .filter(Boolean);
  if (!recipients.length) throw new Error("TRADE_REVIEW_MAIL_TO names no recipient.");
  recipients.forEach(entry => mailbox(entry, "TRADE_REVIEW_MAIL_TO"));
  const boundary = `trade-review-${date.getTime().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  // A boundary of its own for the alternative part, and not a boundary that begins with the outer one: a parser that
  // splits on `--outer` would then cut `--outer-alt` in half, which is how a message can be well formed and still be
  // read wrong by a simple client.
  const alternative = `trade-review-alt-${date.getTime().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const domain = bareAddress(sender).split("@")[1] || "localhost";
  const id = messageId || `<trade-review-${date.getTime().toString(36)}@${domain}>`;
  const headers = [
    `From: ${sender}`,
    `To: ${recipients.join(", ")}`,
    `Subject: ${subject || "Daily trade review"}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: ${id}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`
  ];
  const plain = [
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    String(text || "").replace(/\r?\n/g, "\r\n"),
    ""
  ];
  const parts = [];
  if (html) {
    const encoded = Buffer.from(String(html), "utf8").toString("base64").match(/.{1,76}/g) || [];
    parts.push(
      `--${boundary}`,
      `Content-Type: multipart/alternative; boundary="${alternative}"`,
      "",
      `--${alternative}`,
      ...plain,
      `--${alternative}`,
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: base64",
      "",
      ...encoded,
      "",
      `--${alternative}--`,
      ""
    );
  } else {
    parts.push(`--${boundary}`, ...plain);
  }
  if (attachment) {
    // Base64 in 76-character lines, which is what RFC 2045 asks for and what every client expects of an attachment.
    const encoded = Buffer.from(attachment.content).toString("base64").match(/.{1,76}/g) || [];
    parts.push(
      `--${boundary}`,
      `Content-Type: ${attachment.contentType || "application/octet-stream"}; name="${attachment.filename}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${attachment.filename}"`,
      "",
      ...encoded,
      ""
    );
  }
  parts.push(`--${boundary}--`, "");
  return { id, boundary, recipients: recipients.map(bareAddress), message: `${headers.join("\r\n")}\r\n\r\n${parts.join("\r\n")}` };
}


// A reply is complete when a line starts with three digits and a space: a multi-line reply's continuation lines
// carry a dash instead, which is the one piece of SMTP framing that has to be read rather than assumed.
function isFinalReply(line) {
  return /^\d{3} /.test(line);
}

function makeChannel(socket, { timeoutMs = 20000 } = {}) {
  let buffer = "";
  const waiting = [];
  let closed = null;
  const settle = () => {
    while (waiting.length && (buffer.includes("\r\n") || buffer.includes("\n"))) {
      const lines = [];
      let complete = false;
      while (true) {
        const match = buffer.match(/^(.*?)\r?\n/);
        if (!match) break;
        lines.push(match[1]);
        buffer = buffer.slice(match[0].length);
        if (isFinalReply(match[1])) {
          complete = true;
          break;
        }
      }
      if (!complete) break;
      const waiter = waiting.shift();
      waiter.resolve({ code: Number(lines[lines.length - 1].slice(0, 3)), lines });
    }
    if (!waiting.length) return;
    if (closed) {
      const error = new Error(`the SMTP connection closed before it answered${closed.message ? `: ${closed.message}` : ""}.`);
      while (waiting.length) waiting.shift().reject(error);
    }
  };
  socket.setEncoding("utf8");
  socket.on("data", chunk => {
    buffer += chunk;
    settle();
  });
  socket.on("error", error => {
    closed = error;
    settle();
  });
  socket.on("close", () => {
    closed = closed || new Error("the relay closed the connection");
    settle();
  });
  const read = () =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`the relay did not answer within ${timeoutMs} ms.`)), timeoutMs);
      waiting.push({
        resolve: value => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: error => {
          clearTimeout(timer);
          reject(error);
        }
      });
      settle();
    });
  return {
    read,
    async command(line, expect) {
      socket.write(`${line}\r\n`);
      const reply = await read();
      if (expect && reply.code !== expect) {
        throw new Error(`the relay answered ${reply.code} to ${line.split(" ")[0]} rather than ${expect}: ${reply.lines.join(" ")}`);
      }
      return reply;
    },
    write(raw) {
      socket.write(raw);
    }
  };
}


// DATA's one framing rule: a line that begins with a dot is sent with a second dot, and the message ends with a
// line holding a single dot. The message builder already ends its parts with CRLF, so this only has to escape.
function dotStuff(message) {
  const normalised = String(message).replace(/\r?\n/g, "\r\n");
  const escaped = normalised
    .split("\r\n")
    .map(line => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");
  return `${escaped.endsWith("\r\n") ? escaped : `${escaped}\r\n`}.\r\n`;
}

// One message, over one connection, then QUIT. `dryRun` runs the whole conversation as far as DATA and stops -
// which is what makes a relay's greeting, EHLO and AUTH checkable without sending anything to a mailbox.
async function send({ config, message, timeoutMs = 20000, dryRun = false, log = () => {} } = {}) {
  const described = describeConfig(config);
  if (!described.ok) {
    throw new Error(`The mail is not configured: ${described.missing.join(", ")} ${described.missing.length === 1 ? "is" : "are"} missing.`);
  }
  const host = config.host;
  const port = described.port;
  const implicit = described.mode === "implicit";
  let socket;
  try {
    socket = implicit ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no connection to ${host}:${port} within ${timeoutMs} ms.`)), timeoutMs);
      socket.once(implicit ? "secureConnect" : "connect", () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once("error", error => {
        clearTimeout(timer);
        reject(new Error(`the SMTP connection to ${host}:${port} failed: ${error.message}`));
      });
    });
    let channel = makeChannel(socket, { timeoutMs });
    const greeting = await channel.read();
    if (greeting.code !== 220) throw new Error(`the relay greeted the connection with ${greeting.code}: ${greeting.lines.join(" ")}`);
    let ehlo = await channel.command("EHLO trade-review", 250);
    if (described.mode === "starttls") {
      const offersTls = ehlo.lines.some(line => /STARTTLS/i.test(line));
      if (!offersTls) throw new Error("the relay does not offer STARTTLS, and this client will not send a message in the clear.");
      await channel.command("STARTTLS", 220);
      socket = tls.connect({ socket, servername: host });
      await new Promise((resolve, reject) => {
        socket.once("secureConnect", resolve);
        socket.once("error", error => reject(new Error(`the TLS upgrade failed: ${error.message}`)));
      });
      channel = makeChannel(socket, { timeoutMs });
      ehlo = await channel.command("EHLO trade-review", 250);
    }
    if (config.user) {
      const offersAuth = ehlo.lines.some(line => /AUTH/i.test(line));
      if (!offersAuth) throw new Error("the relay offers no AUTH although a user was supplied, so the message is not sent.");
      await channel.command("AUTH LOGIN", 334);
      await channel.command(Buffer.from(String(config.user), "utf8").toString("base64"), 334);
      const answer = await channel.command(Buffer.from(String(config.password || ""), "utf8").toString("base64"));
      if (answer.code !== 235) {
        // The relay's own words, without the credential that produced them: the password is never in a reply.
        throw new Error(`the relay refused the credential with ${answer.code}: ${answer.lines.join(" ")}`);
      }
      log("authenticated");
    }
    await channel.command(`MAIL FROM:<${bareAddress(config.from)}>`, 250);
    for (const recipient of message.recipients) {
      await channel.command(`RCPT TO:<${recipient}>`, 250);
    }
    await channel.command("DATA", 354);
    if (dryRun) {
      log(`dry run: DATA reached with ${message.recipients.length} recipient(s); nothing was sent`);
      channel.write("QUIT\r\n");
      socket.end();
      return { sent: false, dry_run: true, recipients: message.recipients, message_id: message.id };
    }
    channel.write(dotStuff(message.message));
    const accepted = await channel.read();
    if (accepted.code !== 250) throw new Error(`the relay refused the message with ${accepted.code}: ${accepted.lines.join(" ")}`);
    channel.write("QUIT\r\n");
    socket.end();
    return { sent: true, dry_run: false, recipients: message.recipients, message_id: message.id };
  } catch (error) {
    if (socket) socket.destroy();
    throw error;
  }
}

module.exports = { REQUIRED_KEYS, readConfig, describeConfig, buildMessage, dotStuff, send, mailbox, bareAddress };
