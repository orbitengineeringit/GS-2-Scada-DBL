import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';

export interface SmtpAttachment {
  filename: string;
  contentType: string;
  filePath: string;
  sizeBytes: number;
}

export interface SmtpMessage {
  from: string;
  fromName?: string;
  to: string[];
  bcc?: string[];
  /** Explicit envelope RCPT TO list. Defaults to deduplicated [...to, ...bcc]. */
  envelopeTo?: string[];
  subject: string;
  text: string;
  html?: string;
  attachments?: SmtpAttachment[];
  messageId?: string;
}

export interface SmtpConnectOptions {
  host: string;
  port: number;
  secure: boolean;
  servername: string;
  rejectUnauthorized: boolean;
  ca?: string | Buffer;
}

export interface SmtpUpgradeOptions {
  servername: string;
  rejectUnauthorized: boolean;
  ca?: string | Buffer;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  rejectUnauthorized?: boolean;
  servername?: string;
  timeoutMs?: number;
  ehloDomain?: string;
  ca?: string | Buffer;
  socketFactory?: (opts: SmtpConnectOptions) => Promise<net.Socket | tls.TLSSocket>;
  upgradeTls?: (socket: net.Socket, opts: SmtpUpgradeOptions) => Promise<tls.TLSSocket>;
}

export interface SmtpSendResult {
  accepted: string[];
  messageId: string;
  response: string;
}

interface SmtpReply {
  code: number;
  lines: string[];
  message: string;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const BASE64_LINE_LENGTH = 76;
/** Multiple of 3 bytes (58,368 bytes = 19,456 triplets) so mid-stream base64 never emits `=` padding. */
const ATTACHMENT_CHUNK_BYTES = 57 * 1024;
const CONTROL_CHAR_REGEX = /[\r\n\u0000-\u001f\u007f]/g;
const HAS_CONTROL_CHAR_REGEX = /[\r\n\u0000-\u001f\u007f]/;
const EMAIL_BASIC_REGEX = /^[^\s@<>,;:"'\\]+@[^\s@<>,;:"'\\]+\.[^\s@<>,;:"'\\]+$/;
const CONTENT_TYPE_REGEX = /^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/;

export function sanitizeHeaderValue(value: string): string {
  return String(value ?? '').replace(CONTROL_CHAR_REGEX, ' ').trim();
}

export function validateEnvelopeEmail(raw: string): string {
  const trimmed = String(raw ?? '').trim().toLowerCase();
  if (
    !trimmed ||
    trimmed.length > 254 ||
    HAS_CONTROL_CHAR_REGEX.test(raw) ||
    !EMAIL_BASIC_REGEX.test(trimmed)
  ) {
    throw new Error('Invalid email address for SMTP envelope');
  }
  return trimmed;
}

function encodeHeaderWord(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (!clean) return '';
  if (/^[\x20-\x7e]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function formatAddress(email: string, displayName?: string): string {
  const safeEmail = validateEnvelopeEmail(email);
  if (!displayName) return `<${safeEmail}>`;
  const cleanName = sanitizeHeaderValue(displayName).replace(/["\\]/g, '');
  if (!cleanName) return `<${safeEmail}>`;
  if (/^[\x20-\x7e]*$/.test(cleanName)) {
    return `"${cleanName}" <${safeEmail}>`;
  }
  return `${encodeHeaderWord(cleanName)} <${safeEmail}>`;
}

export function sanitizeAttachmentFilename(filename: string): string {
  const base = path.basename(String(filename ?? 'attachment'));
  const safe = base
    .replace(CONTROL_CHAR_REGEX, '_')
    .replace(/["\\;/:*?<>|]/g, '_')
    .trim()
    .slice(0, 128);
  return safe && safe !== '.' && safe !== '..' ? safe : 'attachment.bin';
}

function sanitizeContentType(contentType: string): string {
  const clean = sanitizeHeaderValue(contentType).split(';')[0]?.trim() ?? '';
  return CONTENT_TYPE_REGEX.test(clean) ? clean : 'application/octet-stream';
}

export function redactSmtpSecrets(input: string, secrets: readonly string[]): string {
  let out = String(input ?? '');
  for (const secret of secrets) {
    if (!secret || secret.length < 2) continue;
    out = out.split(secret).join('[REDACTED]');
  }
  return out;
}

function collectSecrets(config: SmtpConfig): string[] {
  const secrets: string[] = [];
  if (config.pass) {
    secrets.push(config.pass);
    secrets.push(Buffer.from(config.pass, 'utf8').toString('base64'));
  }
  if (config.user && config.pass) {
    secrets.push(Buffer.from(`\0${config.user}\0${config.pass}`, 'utf8').toString('base64'));
  }
  return secrets;
}

function waitForDrain(socket: net.Socket | tls.TLSSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const onDrain = () => {
      cleanup();
      resolve();
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new Error('SMTP connection closed while flushing data'));
    };
    const cleanup = () => {
      socket.off('drain', onDrain);
      socket.off('error', onError);
      socket.off('close', onClose);
    };
    socket.once('drain', onDrain);
    socket.once('error', onError);
    socket.once('close', onClose);
  });
}

async function writeRaw(socket: net.Socket | tls.TLSSocket, data: string | Buffer): Promise<void> {
  if (socket.destroyed) {
    throw new Error('SMTP socket is closed');
  }
  const ok = socket.write(data);
  if (!ok) {
    await waitForDrain(socket);
  }
}

class SmtpDotStuffer {
  private atLineStart = true;
  private pendingCr = false;

  /**
   * Normalize bare LF/CR to CRLF and apply RFC 5321 §4.5.2 leading-dot transparency.
   */
  process(chunk: string): string {
    let out = '';
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      if (this.pendingCr) {
        this.pendingCr = false;
        if (ch === '\n') {
          out += '\r\n';
          this.atLineStart = true;
          continue;
        }
        out += '\r\n';
        this.atLineStart = true;
      }
      if (ch === '\r') {
        this.pendingCr = true;
        continue;
      }
      if (ch === '\n') {
        out += '\r\n';
        this.atLineStart = true;
        continue;
      }
      if (this.atLineStart && ch === '.') {
        out += '..';
      } else {
        out += ch;
      }
      this.atLineStart = false;
    }
    return out;
  }

  finish(): string {
    let out = '';
    if (this.pendingCr) {
      this.pendingCr = false;
      out += '\r\n';
      this.atLineStart = true;
    }
    if (!this.atLineStart) {
      out += '\r\n';
      this.atLineStart = true;
    }
    return `${out}.\r\n`;
  }
}

class SmtpLineReader {
  private buffer = '';
  private lines: string[] = [];
  private closedError: Error | null = null;
  private waiters: Array<{
    resolve: (reply: SmtpReply) => void;
    reject: (err: Error) => void;
  }> = [];
  private readyReplies: SmtpReply[] = [];

  private readonly onData = (chunk: Buffer | string) => {
    this.buffer += chunk.toString('utf8');
    let newlineIdx: number;
    while ((newlineIdx = this.buffer.indexOf('\n')) !== -1) {
      let line = this.buffer.slice(0, newlineIdx);
      this.buffer = this.buffer.slice(newlineIdx + 1);
      if (line.endsWith('\r')) {
        line = line.slice(0, -1);
      }
      this.handleLine(line);
    }
  };

  private readonly onError = (err: Error) => {
    this.fail(err);
  };

  private readonly onClose = () => {
    this.fail(new Error('SMTP connection closed unexpectedly'));
  };

  private readonly onTimeout = () => {
    const err = new Error('SMTP socket timed out');
    this.fail(err);
    this.socket.destroy(err);
  };

  constructor(private readonly socket: net.Socket | tls.TLSSocket) {
    socket.on('data', this.onData);
    socket.on('error', this.onError);
    socket.on('close', this.onClose);
    socket.on('timeout', this.onTimeout);
  }

  detach(): void {
    this.socket.off('data', this.onData);
    this.socket.off('error', this.onError);
    this.socket.off('close', this.onClose);
    this.socket.off('timeout', this.onTimeout);
  }

  private handleLine(line: string): void {
    const match = /^(\d{3})([ -])(.*)$/.exec(line);
    if (!match) {
      this.lines.push(line);
      return;
    }
    const code = Number.parseInt(match[1], 10);
    const sep = match[2];
    this.lines.push(match[3]);
    if (sep === ' ') {
      const reply: SmtpReply = {
        code,
        lines: this.lines,
        message: this.lines.join(' ').trim(),
      };
      this.lines = [];
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter.resolve(reply);
      } else {
        this.readyReplies.push(reply);
      }
    }
  }

  private fail(err: Error): void {
    if (this.closedError) return;
    this.closedError = err;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift()!;
      waiter.reject(err);
    }
  }

  readReply(): Promise<SmtpReply> {
    const queued = this.readyReplies.shift();
    if (queued) return Promise.resolve(queued);
    if (this.closedError) return Promise.reject(this.closedError);
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }
}

function wrapBase64(b64: string): string {
  if (!b64) return '';
  let out = '';
  for (let i = 0; i < b64.length; i += BASE64_LINE_LENGTH) {
    out += `${b64.slice(i, i + BASE64_LINE_LENGTH)}\r\n`;
  }
  return out;
}

function parseCapabilities(reply: SmtpReply): {
  startTls: boolean;
  authMethods: Set<string>;
} {
  let startTls = false;
  const authMethods = new Set<string>();
  for (const rawLine of reply.lines) {
    const line = rawLine.trim().toUpperCase();
    if (line === 'STARTTLS') {
      startTls = true;
    } else if (line.startsWith('AUTH ')) {
      for (const token of line.slice(5).split(/\s+/)) {
        if (token) authMethods.add(token);
      }
    }
  }
  return { startTls, authMethods };
}

function defaultConnect(opts: SmtpConnectOptions): Promise<net.Socket | tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => reject(err);
    if (opts.secure) {
      const socket = tls.connect({
        host: opts.host,
        port: opts.port,
        servername: opts.servername,
        rejectUnauthorized: opts.rejectUnauthorized,
        ca: opts.ca,
      });
      socket.once('error', onError);
      socket.once('secureConnect', () => {
        socket.off('error', onError);
        resolve(socket);
      });
      return;
    }
    const socket = net.createConnection({ host: opts.host, port: opts.port });
    socket.once('error', onError);
    socket.once('connect', () => {
      socket.off('error', onError);
      resolve(socket);
    });
  });
}

function defaultUpgradeTls(
  socket: net.Socket,
  opts: SmtpUpgradeOptions,
): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const tlsSocket = tls.connect({
      socket,
      servername: opts.servername,
      rejectUnauthorized: opts.rejectUnauthorized,
      ca: opts.ca,
    });
    const onError = (err: Error) => reject(err);
    tlsSocket.once('error', onError);
    tlsSocket.once('secureConnect', () => {
      tlsSocket.off('error', onError);
      resolve(tlsSocket);
    });
  });
}

async function sendCommand(
  socket: net.Socket | tls.TLSSocket,
  reader: SmtpLineReader,
  cmd: string,
  expectedCodes: readonly number[],
  label: string,
  secrets: readonly string[],
): Promise<SmtpReply> {
  await writeRaw(socket, `${cmd}\r\n`);
  const reply = await reader.readReply();
  if (!expectedCodes.includes(reply.code)) {
    throw new Error(
      redactSmtpSecrets(`SMTP ${label} failed (${reply.code}): ${reply.message}`, secrets),
    );
  }
  return reply;
}

async function streamAttachmentBase64(
  socket: net.Socket | tls.TLSSocket,
  stuffer: SmtpDotStuffer,
  filePath: string,
): Promise<void> {
  const handle = await fs.promises.open(filePath, 'r');
  const buf = Buffer.allocUnsafe(ATTACHMENT_CHUNK_BYTES);
  let leftoverBytes = 0;
  let carry = '';
  try {
    for (;;) {
      const { bytesRead } = await handle.read(
        buf,
        leftoverBytes,
        ATTACHMENT_CHUNK_BYTES - leftoverBytes,
        null,
      );
      if (bytesRead === 0) break;
      const totalBytes = leftoverBytes + bytesRead;
      const remainder = totalBytes % 3;
      const encodeBytes = totalBytes - remainder;
      if (encodeBytes > 0) {
        const b64 = carry + buf.subarray(0, encodeBytes).toString('base64');
        let out = '';
        let offset = 0;
        while (offset + BASE64_LINE_LENGTH <= b64.length) {
          out += `${b64.slice(offset, offset + BASE64_LINE_LENGTH)}\r\n`;
          offset += BASE64_LINE_LENGTH;
        }
        carry = b64.slice(offset);
        if (out) {
          await writeRaw(socket, stuffer.process(out));
        }
      }
      if (remainder > 0) {
        buf.copy(buf, 0, encodeBytes, totalBytes);
      }
      leftoverBytes = remainder;
    }
    if (leftoverBytes > 0) {
      carry += buf.subarray(0, leftoverBytes).toString('base64');
    }
    while (carry.length > BASE64_LINE_LENGTH) {
      await writeRaw(socket, stuffer.process(`${carry.slice(0, BASE64_LINE_LENGTH)}\r\n`));
      carry = carry.slice(BASE64_LINE_LENGTH);
    }
    if (carry) {
      await writeRaw(socket, stuffer.process(`${carry}\r\n`));
    }
  } finally {
    await handle.close();
  }
}

function normalizeRecipientList(rawList: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawList) {
    const email = validateEnvelopeEmail(raw);
    if (!seen.has(email)) {
      seen.add(email);
      out.push(email);
    }
  }
  return out;
}

/**
 * Zero-dependency RFC 5321 / 5322 / 2045 SMTP client supporting implicit TLS (465),
 * STARTTLS upgrade (587, never sends AUTH before TLS), multi-line replies,
 * dot-stuffing, header sanitization, and streaming base64 file attachments.
 */
export async function sendSmtpMail(
  config: SmtpConfig,
  message: SmtpMessage,
): Promise<SmtpSendResult> {
  const host = sanitizeHeaderValue(config.host);
  if (!host) throw new Error('SMTP host is required');
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('SMTP port must be between 1 and 65535');
  }

  const fromEmail = validateEnvelopeEmail(message.from);
  const toHeaderList = normalizeRecipientList(message.to);
  const bccList = normalizeRecipientList(message.bcc ?? []);
  const envelopeRecipients = normalizeRecipientList(
    message.envelopeTo ?? [...toHeaderList, ...bccList],
  );
  if (toHeaderList.length === 0) {
    throw new Error('SMTP message requires at least one To header recipient');
  }
  if (envelopeRecipients.length === 0) {
    throw new Error('SMTP message requires at least one envelope recipient');
  }

  const attachments = message.attachments ?? [];
  const timeoutMs = Math.max(1000, config.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const rejectUnauthorized = config.rejectUnauthorized ?? true;
  const servername = sanitizeHeaderValue(config.servername ?? host);
  const ehloDomain =
    sanitizeHeaderValue(config.ehloDomain ?? 'scada.local').replace(/[^a-zA-Z0-9.-]/g, '') ||
    'scada.local';
  const secrets = collectSecrets(config);
  const messageIdDomain = fromEmail.split('@')[1] || 'orbit.local';
  const messageId =
    message.messageId && !HAS_CONTROL_CHAR_REGEX.test(message.messageId)
      ? message.messageId
      : `<${crypto.randomUUID()}@${messageIdDomain}>`;

  const connectFn = config.socketFactory ?? defaultConnect;
  const upgradeFn = config.upgradeTls ?? defaultUpgradeTls;

  let socket: net.Socket | tls.TLSSocket | null = null;
  let reader: SmtpLineReader | null = null;
  let isTls = config.secure;

  try {
    socket = await connectFn({
      host,
      port: config.port,
      secure: config.secure,
      servername,
      rejectUnauthorized,
      ca: config.ca,
    });
    socket.setTimeout(timeoutMs);
    reader = new SmtpLineReader(socket);

    const greeting = await reader.readReply();
    if (greeting.code !== 220) {
      throw new Error(
        redactSmtpSecrets(`SMTP greeting failed (${greeting.code}): ${greeting.message}`, secrets),
      );
    }

    let ehloReply = await sendCommand(
      socket,
      reader,
      `EHLO ${ehloDomain}`,
      [250],
      'EHLO',
      secrets,
    );
    let caps = parseCapabilities(ehloReply);

    const hasCredentials = Boolean(config.user && config.pass);
    if (!isTls && (hasCredentials || caps.startTls)) {
      if (!caps.startTls) {
        throw new Error(
          'SMTP server does not advertise STARTTLS; refusing to send credentials over plaintext',
        );
      }
      await sendCommand(socket, reader, 'STARTTLS', [220], 'STARTTLS', secrets);
      reader.detach();
      const plainSocket = socket as net.Socket;
      socket = await upgradeFn(plainSocket, {
        servername,
        rejectUnauthorized,
        ca: config.ca,
      });
      socket.setTimeout(timeoutMs);
      reader = new SmtpLineReader(socket);
      isTls = true;
      ehloReply = await sendCommand(
        socket,
        reader,
        `EHLO ${ehloDomain}`,
        [250],
        'EHLO (post-STARTTLS)',
        secrets,
      );
      caps = parseCapabilities(ehloReply);
    }

    if (hasCredentials) {
      if (!isTls) {
        throw new Error('Refusing to authenticate over an unencrypted SMTP connection');
      }
      const user = config.user!;
      const pass = config.pass!;
      const canPlain = caps.authMethods.size === 0 || caps.authMethods.has('PLAIN');
      const canLogin = caps.authMethods.has('LOGIN');
      let authenticated = false;

      if (canPlain) {
        const plainToken = Buffer.from(`\0${user}\0${pass}`, 'utf8').toString('base64');
        await writeRaw(socket, `AUTH PLAIN ${plainToken}\r\n`);
        const authReply = await reader.readReply();
        if (authReply.code === 235) {
          authenticated = true;
        } else if (!canLogin || (authReply.code !== 500 && authReply.code !== 502 && authReply.code !== 504)) {
          throw new Error(
            redactSmtpSecrets(
              `SMTP AUTH PLAIN failed (${authReply.code}): ${authReply.message}`,
              secrets,
            ),
          );
        }
      }

      if (!authenticated) {
        if (!canLogin) {
          throw new Error('SMTP server does not support AUTH PLAIN or AUTH LOGIN');
        }
        await sendCommand(socket, reader, 'AUTH LOGIN', [334], 'AUTH LOGIN', secrets);
        await sendCommand(
          socket,
          reader,
          Buffer.from(user, 'utf8').toString('base64'),
          [334],
          'AUTH LOGIN username',
          secrets,
        );
        await sendCommand(
          socket,
          reader,
          Buffer.from(pass, 'utf8').toString('base64'),
          [235],
          'AUTH LOGIN password',
          secrets,
        );
      }
    }

    await sendCommand(
      socket,
      reader,
      `MAIL FROM:<${fromEmail}>`,
      [250],
      'MAIL FROM',
      secrets,
    );

    const accepted: string[] = [];
    for (const rcpt of envelopeRecipients) {
      await sendCommand(
        socket,
        reader,
        `RCPT TO:<${rcpt}>`,
        [250, 251],
        'RCPT TO',
        secrets,
      );
      accepted.push(rcpt);
    }

    await sendCommand(socket, reader, 'DATA', [354], 'DATA', secrets);

    const stuffer = new SmtpDotStuffer();
    const subjectHeader = encodeHeaderWord(message.subject);
    const headers: string[] = [
      `Date: ${new Date().toUTCString()}`,
      `From: ${formatAddress(fromEmail, message.fromName)}`,
      // BCC privacy: never write a Bcc header onto the wire; BCC recipients receive RCPT TO only.
      `To: ${toHeaderList.map((addr) => formatAddress(addr)).join(', ')}`,
      `Subject: ${subjectHeader}`,
      `Message-ID: ${messageId}`,
      'MIME-Version: 1.0',
      'Auto-Submitted: auto-generated',
    ];

    const hasAttachments = attachments.length > 0;
    const hasHtml = typeof message.html === 'string' && message.html.length > 0;
    const mixedBoundary = `----=_OrbitMixed_${crypto.randomBytes(12).toString('hex')}`;
    const altBoundary = `----=_OrbitAlt_${crypto.randomBytes(12).toString('hex')}`;

    if (hasAttachments) {
      headers.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`);
    } else if (hasHtml) {
      headers.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`);
    } else {
      headers.push('Content-Type: text/plain; charset="utf-8"');
      headers.push('Content-Transfer-Encoding: base64');
    }

    await writeRaw(socket, stuffer.process(`${headers.join('\r\n')}\r\n\r\n`));

    const activeSocket = socket;
    const writeTextAndHtml = async (sock: net.Socket | tls.TLSSocket, insideMixed: boolean) => {
      if (insideMixed && hasHtml) {
        await writeRaw(
          sock,
          stuffer.process(
            `--${mixedBoundary}\r\n` +
              `Content-Type: multipart/alternative; boundary="${altBoundary}"\r\n\r\n`,
          ),
        );
      }
      if (hasHtml) {
        await writeRaw(
          sock,
          stuffer.process(
            `--${altBoundary}\r\n` +
              'Content-Type: text/plain; charset="utf-8"\r\n' +
              'Content-Transfer-Encoding: base64\r\n\r\n' +
              wrapBase64(Buffer.from(message.text, 'utf8').toString('base64')) +
              `\r\n--${altBoundary}\r\n` +
              'Content-Type: text/html; charset="utf-8"\r\n' +
              'Content-Transfer-Encoding: base64\r\n\r\n' +
              wrapBase64(Buffer.from(message.html!, 'utf8').toString('base64')) +
              `\r\n--${altBoundary}--\r\n`,
          ),
        );
      } else {
        if (insideMixed) {
          await writeRaw(
            sock,
            stuffer.process(
              `--${mixedBoundary}\r\n` +
                'Content-Type: text/plain; charset="utf-8"\r\n' +
                'Content-Transfer-Encoding: base64\r\n\r\n',
            ),
          );
        }
        await writeRaw(
          sock,
          stuffer.process(wrapBase64(Buffer.from(message.text, 'utf8').toString('base64'))),
        );
      }
    };

    await writeTextAndHtml(activeSocket, hasAttachments);

    if (hasAttachments) {
      for (const att of attachments) {
        const safeName = sanitizeAttachmentFilename(att.filename);
        const safeType = sanitizeContentType(att.contentType);
        await writeRaw(
          socket,
          stuffer.process(
            `\r\n--${mixedBoundary}\r\n` +
              `Content-Type: ${safeType}; name="${safeName}"\r\n` +
              'Content-Transfer-Encoding: base64\r\n' +
              `Content-Disposition: attachment; filename="${safeName}"\r\n\r\n`,
          ),
        );
        await streamAttachmentBase64(socket, stuffer, att.filePath);
      }
      await writeRaw(socket, stuffer.process(`\r\n--${mixedBoundary}--\r\n`));
    }

    await writeRaw(socket, stuffer.finish());
    const dataReply = await reader.readReply();
    if (dataReply.code !== 250) {
      throw new Error(
        redactSmtpSecrets(
          `SMTP DATA submission failed (${dataReply.code}): ${dataReply.message}`,
          secrets,
        ),
      );
    }

    try {
      await writeRaw(socket, 'QUIT\r\n');
      await reader.readReply();
    } catch {
      // Ignore disconnect after message has already been accepted (250).
    }

    return {
      accepted,
      messageId,
      response: redactSmtpSecrets(dataReply.message, secrets),
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Unknown SMTP error';
    throw new Error(redactSmtpSecrets(rawMsg, secrets));
  } finally {
    reader?.detach();
    if (socket && !socket.destroyed) {
      socket.destroy();
    }
  }
}
