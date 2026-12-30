import 'server-only';
import net from 'node:net';
import tls from 'node:tls';

export type RespPrimitive = string | number | null | Error;
export type RespValue = RespPrimitive | RespValue[];

const DEFAULT_TIMEOUT_MS = 10_000;

export function encodeRespCommand(args: Array<string | number>): Buffer {
  const parts: Buffer[] = [Buffer.from(`*${args.length}\r\n`, 'utf8')];
  for (const arg of args) {
    const buf = Buffer.from(String(arg), 'utf8');
    parts.push(Buffer.from(`$${buf.length}\r\n`, 'utf8'));
    parts.push(buf);
    parts.push(Buffer.from('\r\n', 'utf8'));
  }
  return Buffer.concat(parts);
}

export function parseRespValue(
  buf: Buffer,
  offset = 0
): { value: RespValue; nextOffset: number } | null {
  if (offset >= buf.length) return null;

  const prefix = buf[offset];
  const crlf = buf.indexOf('\r\n', offset + 1);
  if (crlf === -1) return null;

  const headerLine = buf.toString('utf8', offset + 1, crlf);

  // '+' Simple String
  if (prefix === 0x2b) {
    return { value: headerLine, nextOffset: crlf + 2 };
  }

  // '-' Error
  if (prefix === 0x2d) {
    return { value: new Error(headerLine), nextOffset: crlf + 2 };
  }

  // ':' Integer
  if (prefix === 0x3a) {
    return { value: Number(headerLine), nextOffset: crlf + 2 };
  }

  // '$' Bulk String
  if (prefix === 0x24) {
    const byteLength = Number(headerLine);
    if (!Number.isInteger(byteLength)) {
      throw new Error(`Invalid Redis bulk string length: ${headerLine}`);
    }
    if (byteLength === -1) {
      return { value: null, nextOffset: crlf + 2 };
    }
    const dataStart = crlf + 2;
    const dataEnd = dataStart + byteLength;
    if (dataEnd + 2 > buf.length) return null;
    return {
      value: buf.toString('utf8', dataStart, dataEnd),
      nextOffset: dataEnd + 2,
    };
  }

  // '*' Array
  if (prefix === 0x2a) {
    const count = Number(headerLine);
    if (!Number.isInteger(count)) {
      throw new Error(`Invalid Redis array length: ${headerLine}`);
    }
    if (count === -1) {
      return { value: null, nextOffset: crlf + 2 };
    }
    let cursor = crlf + 2;
    const items: RespValue[] = [];
    for (let i = 0; i < count; i += 1) {
      const parsed = parseRespValue(buf, cursor);
      if (!parsed) return null;
      items.push(parsed.value);
      cursor = parsed.nextOffset;
    }
    return { value: items, nextOffset: cursor };
  }

  throw new Error(`Unexpected Redis RESP prefix byte: ${prefix}`);
}

/**
 * Execute one or more Redis commands over redis:// or rediss:// using a clean
 * per-request pipelined socket so serverless lambdas never retain dangling sockets.
 */
export async function execRedisTcpPipeline(
  redisUrl: string,
  commands: Array<Array<string | number>>
): Promise<RespValue[]> {
  if (commands.length === 0) return [];

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(redisUrl);
  } catch {
    throw new Error('Invalid REDIS_URL format.');
  }

  const useTls = parsedUrl.protocol === 'rediss:';
  if (!useTls && parsedUrl.protocol !== 'redis:') {
    throw new Error(`Unsupported Redis protocol: ${parsedUrl.protocol}`);
  }

  const host = parsedUrl.hostname;
  const port = Number(parsedUrl.port || '6379');
  if (!host || !Number.isFinite(port) || port <= 0) {
    throw new Error('REDIS_URL is missing a valid host or port.');
  }

  const username = parsedUrl.username ? decodeURIComponent(parsedUrl.username) : '';
  const password = parsedUrl.password ? decodeURIComponent(parsedUrl.password) : '';

  const allCommands: Array<Array<string | number>> = [];
  let hasAuth = false;
  if (password) {
    hasAuth = true;
    allCommands.push(username ? ['AUTH', username, password] : ['AUTH', password]);
  }
  allCommands.push(...commands);
  const expectedReplies = (hasAuth ? 1 : 0) + commands.length;

  const payload = Buffer.concat([
    ...allCommands.map(encodeRespCommand),
    encodeRespCommand(['QUIT']),
  ]);

  return new Promise<RespValue[]>((resolve, reject) => {
    let settled = false;
    let incoming: Buffer = Buffer.alloc(0);
    const replies: RespValue[] = [];

    const socket = useTls
      ? tls.connect({
          host,
          port,
          servername: host,
          rejectUnauthorized: true,
        })
      : net.connect({ host, port });

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(err);
    };

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      socket.end();

      if (hasAuth) {
        const authReply = replies[0];
        if (authReply instanceof Error) {
          reject(new Error(`Redis authentication failed: ${authReply.message}`));
          return;
        }
      }

      const commandReplies = hasAuth ? replies.slice(1) : replies;
      for (const reply of commandReplies) {
        if (reply instanceof Error) {
          reject(new Error(`Redis command failed: ${reply.message}`));
          return;
        }
      }
      resolve(commandReplies);
    };

    socket.setTimeout(DEFAULT_TIMEOUT_MS, () => {
      finishError(new Error(`Redis connection timed out after ${DEFAULT_TIMEOUT_MS}ms.`));
    });

    const connectEvent = useTls ? 'secureConnect' : 'connect';
    socket.once(connectEvent, () => {
      socket.write(payload);
    });

    socket.on('data', (chunk: Buffer) => {
      incoming = incoming.length === 0 ? chunk : Buffer.concat([incoming, chunk]);

      try {
        let offset = 0;
        while (replies.length < expectedReplies) {
          const parsed = parseRespValue(incoming, offset);
          if (!parsed) break;
          replies.push(parsed.value);
          offset = parsed.nextOffset;
        }
        if (offset > 0) {
          incoming = incoming.subarray(offset);
        }
        if (replies.length >= expectedReplies) {
          finishSuccess();
        }
      } catch (err) {
        finishError(err instanceof Error ? err : new Error('Failed to parse Redis reply.'));
      }
    });

    socket.once('error', (err) => {
      finishError(err);
    });

    socket.once('close', () => {
      if (!settled) {
        finishError(new Error('Redis connection closed before returning all replies.'));
      }
    });
  });
}
