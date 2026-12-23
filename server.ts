import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import accountRouter from './src/routes/account.ts';
import adminRouter from './src/routes/admin.ts';
import aiRouter from './src/routes/ai.ts';
import authRouter from './src/routes/auth.ts';
import publicRouter from './src/routes/public.ts';
import requestsRouter from './src/routes/requests.ts';

const COMPRESSIBLE_CONTENT_TYPE =
  /^(?:text\/(?!event-stream\b)|application\/(?:json|javascript|xml)\b|image\/svg\+xml\b)/i;
const MIN_COMPRESS_BYTES = 1024;
const STREAM_THRESHOLD_BYTES = 64 * 1024;

function pickEncoding(req: Request): 'br' | 'gzip' | null {
  const header = req.headers['accept-encoding'];
  if (!header) return null;
  const value = Array.isArray(header) ? header.join(',') : header;
  if (/\bbr\b/i.test(value)) return 'br';
  if (/\bgzip\b/i.test(value)) return 'gzip';
  return null;
}

function getHeaderValue(
  res: Response,
  name: string,
  extraHeaders?: Record<string, unknown> | readonly string[]
): string | undefined {
  if (extraHeaders && !Array.isArray(extraHeaders)) {
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (k.toLowerCase() === lower && v !== undefined) {
        return Array.isArray(v) ? v.join(',') : String(v);
      }
    }
  }
  const existing = res.getHeader(name);
  if (existing === undefined) return undefined;
  return Array.isArray(existing) ? existing.join(',') : String(existing);
}

function toBuffer(chunk: unknown, encoding?: BufferEncoding): Buffer {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (chunk instanceof Uint8Array) return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  return Buffer.from(String(chunk), encoding || 'utf8');
}

function compressionMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.vary('Accept-Encoding');

  if (
    req.method === 'HEAD' ||
    req.headers['x-no-compression'] ||
    req.path === '/api/ai/chat/stream' ||
    req.originalUrl.startsWith('/api/ai/chat/stream')
  ) {
    next();
    return;
  }

  const encoding = pickEncoding(req);
  if (!encoding) {
    next();
    return;
  }

  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  let mode: 'undecided' | 'passthrough' | 'buffering' | 'streaming' = 'undecided';
  let bufferedChunks: Buffer[] = [];
  let bufferedLength = 0;
  let pendingWriteHeadArgs: unknown[] | null = null;
  let compressStream: zlib.BrotliCompress | zlib.Gzip | null = null;

  const extractWriteHead = (
    args: unknown[]
  ): { statusCode: number; headers?: Record<string, unknown> | readonly string[] } => {
    const statusCode = typeof args[0] === 'number' ? args[0] : res.statusCode;
    const headers = (typeof args[1] === 'string' ? args[2] : args[1]) as
      | Record<string, unknown>
      | readonly string[]
      | undefined;
    return { statusCode, headers };
  };

  const restore = (): void => {
    res.writeHead = origWriteHead as typeof res.writeHead;
    res.write = origWrite as typeof res.write;
    res.end = origEnd as typeof res.end;
  };

  const applyPendingWriteHead = (): void => {
    if (!pendingWriteHeadArgs) return;
    const args = pendingWriteHeadArgs;
    pendingWriteHeadArgs = null;
    const { statusCode, headers: maybeHeaders } = extractWriteHead(args);
    res.statusCode = statusCode;
    if (maybeHeaders && typeof maybeHeaders === 'object' && !Array.isArray(maybeHeaders)) {
      for (const [k, v] of Object.entries(maybeHeaders)) {
        if (v !== undefined) {
          res.setHeader(k, v as string | number | readonly string[]);
        }
      }
    }
  };

  const shouldBypass = (
    statusCode: number,
    headers?: Record<string, unknown> | readonly string[]
  ): boolean => {
    if (res.headersSent) return true;
    if (statusCode === 204 || statusCode === 206 || statusCode === 304) return true;
    if (getHeaderValue(res, 'content-encoding', headers)) return true;
    if (getHeaderValue(res, 'x-no-compression', headers)) return true;
    const contentType = getHeaderValue(res, 'content-type', headers);
    if (!contentType || !COMPRESSIBLE_CONTENT_TYPE.test(contentType.trim())) return true;
    const contentLengthHeader = getHeaderValue(res, 'content-length', headers);
    if (contentLengthHeader !== undefined) {
      const len = Number(contentLengthHeader);
      if (Number.isFinite(len) && len < MIN_COMPRESS_BYTES) return true;
    }
    return false;
  };

  const enterPassthrough = (): void => {
    if (mode === 'passthrough') return;
    mode = 'passthrough';
    restore();
    if (pendingWriteHeadArgs) {
      const args = pendingWriteHeadArgs;
      pendingWriteHeadArgs = null;
      (origWriteHead as (...a: unknown[]) => unknown)(...args);
    }
    if (bufferedChunks.length > 0) {
      for (const c of bufferedChunks) {
        origWrite(c);
      }
      bufferedChunks = [];
      bufferedLength = 0;
    }
  };

  const enterStreaming = (): void => {
    mode = 'streaming';
    applyPendingWriteHead();
    res.setHeader('Content-Encoding', encoding);
    res.removeHeader('Content-Length');
    compressStream =
      encoding === 'br'
        ? zlib.createBrotliCompress({
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          })
        : zlib.createGzip();
    compressStream.on('data', (chunk: Buffer) => {
      origWrite(chunk);
    });
    compressStream.on('end', () => {
      origEnd();
    });
    compressStream.on('error', () => {
      if (!res.writableEnded) {
        origEnd();
      }
    });
    for (const c of bufferedChunks) {
      compressStream.write(c);
    }
    bufferedChunks = [];
    bufferedLength = 0;
  };

  res.writeHead = function (this: Response, ...args: unknown[]): Response {
    const statusCode = typeof args[0] === 'number' ? args[0] : res.statusCode;
    const maybeHeaders = (typeof args[1] === 'string' ? args[2] : args[1]) as
      | Record<string, unknown>
      | readonly string[]
      | undefined;

    if (mode === 'undecided') {
      if (shouldBypass(statusCode, maybeHeaders)) {
        mode = 'passthrough';
        restore();
        return (origWriteHead as (...a: unknown[]) => Response)(...args);
      }
      pendingWriteHeadArgs = args as Parameters<typeof res.writeHead>;
      return this;
    }

    return (origWriteHead as (...a: unknown[]) => Response)(...args);
  } as typeof res.writeHead;

  res.write = function (
    this: Response,
    chunk: unknown,
    encodingOrCb?: BufferEncoding | ((error: Error | null | undefined) => void),
    cb?: (error: Error | null | undefined) => void
  ): boolean {
    const chunkEncoding = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
    const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;

    if (mode === 'undecided') {
      const pending = pendingWriteHeadArgs
        ? extractWriteHead(pendingWriteHeadArgs)
        : { statusCode: res.statusCode, headers: undefined };
      if (shouldBypass(pending.statusCode, pending.headers)) {
        enterPassthrough();
        return (origWrite as (...a: unknown[]) => boolean)(chunk, encodingOrCb, cb);
      }
      mode = 'buffering';
    }

    if (mode === 'passthrough') {
      return (origWrite as (...a: unknown[]) => boolean)(chunk, encodingOrCb, cb);
    }

    const buf = toBuffer(chunk, chunkEncoding);
    if (mode === 'buffering') {
      bufferedChunks.push(buf);
      bufferedLength += buf.length;
      if (bufferedLength >= STREAM_THRESHOLD_BYTES) {
        enterStreaming();
      }
      if (callback) callback(null);
      return true;
    }

    if (compressStream) {
      return compressStream.write(buf, callback);
    }
    return true;
  } as typeof res.write;

  res.end = function (
    this: Response,
    chunk?: unknown,
    encodingOrCb?: BufferEncoding | (() => void),
    cb?: () => void
  ): Response {
    const hasChunk = chunk !== undefined && chunk !== null && typeof chunk !== 'function';
    const chunkEncoding = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
    const callback =
      typeof chunk === 'function'
        ? (chunk as () => void)
        : typeof encodingOrCb === 'function'
          ? encodingOrCb
          : cb;

    if (mode === 'streaming' && compressStream) {
      if (hasChunk) {
        compressStream.end(toBuffer(chunk, chunkEncoding), callback);
      } else {
        compressStream.end(callback);
      }
      return this;
    }

    if (mode === 'undecided') {
      const pending = pendingWriteHeadArgs
        ? extractWriteHead(pendingWriteHeadArgs)
        : { statusCode: res.statusCode, headers: undefined };
      if (shouldBypass(pending.statusCode, pending.headers)) {
        enterPassthrough();
        return (origEnd as (...a: unknown[]) => Response)(chunk, encodingOrCb, cb);
      }
      mode = 'buffering';
    }

    if (mode === 'passthrough') {
      return (origEnd as (...a: unknown[]) => Response)(chunk, encodingOrCb, cb);
    }

    if (hasChunk) {
      const buf = toBuffer(chunk, chunkEncoding);
      bufferedChunks.push(buf);
      bufferedLength += buf.length;
    }

    if (bufferedLength < MIN_COMPRESS_BYTES) {
      enterPassthrough();
      if (callback) {
        origEnd(callback);
      } else {
        origEnd();
      }
      return this;
    }

    const raw =
      bufferedChunks.length === 1 ? bufferedChunks[0] : Buffer.concat(bufferedChunks, bufferedLength);
    bufferedChunks = [];
    bufferedLength = 0;

    const finish = (err: Error | null, compressed?: Buffer): void => {
      restore();
      applyPendingWriteHead();
      if (err || !compressed || compressed.length >= raw.length) {
        if (!res.headersSent) {
          res.setHeader('Content-Length', raw.length);
        }
        origEnd(raw, callback);
        return;
      }
      if (!res.headersSent) {
        res.setHeader('Content-Encoding', encoding);
        res.setHeader('Content-Length', compressed.length);
      }
      origEnd(compressed, callback);
    };

    if (encoding === 'br') {
      zlib.brotliCompress(
        raw,
        { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
        finish
      );
    } else {
      zlib.gzip(raw, finish);
    }

    return this;
  } as typeof res.end;

  next();
}

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT || '3000');

  app.set('trust proxy', true);
  app.use(compressionMiddleware);

  app.use('/api/ai', express.json({ limit: '25mb' }));
  app.use('/api/admin', express.json({ limit: '10mb' }));
  app.use(express.json({ limit: '2mb' }));

  app.use('/api/auth', authRouter);
  app.use('/api/account', accountRouter);
  app.use('/api/requests', requestsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api', publicRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), { maxAge: '1y', immutable: true })
    );
    app.use(
      '/src/assets',
      express.static(path.join(distDir, 'src/assets'), { maxAge: '30d', immutable: false })
    );
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.get('*', async (req, res, next) => {
      try {
        const htmlPath = path.resolve(process.cwd(), 'index.html');
        const template = await fs.promises.readFile(htmlPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Connect Civi running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
