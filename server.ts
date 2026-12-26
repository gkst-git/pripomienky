import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fallbackDistDir = path.join(os.tmpdir(), 'dennik-zmeny-dist');
const port = Number(process.env.PORT) || 3000;
const host = '0.0.0.0';

function isValidBuildDir(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, 'index.html')) &&
    fs.existsSync(path.join(dir, 'assets'))
  );
}

function findDistDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'dist'),
    path.resolve(__dirname, 'dist'),
    path.resolve(__dirname, '..', 'dist'),
    path.resolve(__dirname),
    fallbackDistDir,
  ];
  for (const dir of candidates) {
    if (isValidBuildDir(dir)) {
      return dir;
    }
  }
  return null;
}

function runViteBuildSubprocess(outDir?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const viteBin = path.resolve(
      process.cwd(),
      'node_modules',
      'vite',
      'bin',
      'vite.js',
    );
    const args = [viteBin, 'build'];
    if (outDir) {
      args.push('--outDir', outDir, '--emptyOutDir');
    }

    const child = spawn(process.execPath, args, {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: 'inherit',
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`vite build exited with code ${code}`));
      }
    });
  });
}

function initStaticHandler(dir: string): express.RequestHandler {
  return express.static(dir, {
    index: 'index.html',
    maxAge: '1h',
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  });
}

let activeDistDir: string | null = findDistDir();
let staticHandler: express.RequestHandler | null = activeDistDir
  ? initStaticHandler(activeDistDir)
  : null;
let buildPromise: Promise<string | null> | null = null;

async function ensureBuilt(): Promise<string | null> {
  if (activeDistDir && isValidBuildDir(activeDistDir)) {
    if (!staticHandler) {
      staticHandler = initStaticHandler(activeDistDir);
    }
    return activeDistDir;
  }

  const existing = findDistDir();
  if (existing) {
    activeDistDir = existing;
    staticHandler = initStaticHandler(existing);
    return existing;
  }

  if (!buildPromise) {
    buildPromise = (async () => {
      try {
        console.log('Building frontend assets via Vite subprocess...');
        try {
          await runViteBuildSubprocess();
        } catch (primaryErr) {
          console.warn(
            'Primary dist build failed, retrying in tmpdir:',
            primaryErr,
          );
          await runViteBuildSubprocess(fallbackDistDir);
        }

        const builtDir = findDistDir();
        if (builtDir) {
          activeDistDir = builtDir;
          staticHandler = initStaticHandler(builtDir);
          console.log(`Frontend build ready at ${builtDir}`);
          return builtDir;
        }
        console.error('Vite build completed but no dist/index.html was found.');
        buildPromise = null;
        return null;
      } catch (err) {
        console.error('Automatic Vite build failed:', err);
        buildPromise = null;
        return null;
      }
    })();
  }

  return buildPromise;
}

const app = express();
app.disable('x-powered-by');

app.get(['/health', '/healthz'], (_req, res) => {
  res.status(200).json({ status: 'ok', built: Boolean(activeDistDir) });
});

app.use((req, res, next) => {
  ensureBuilt()
    .then((dir) => {
      if (!dir || !staticHandler) {
        next();
        return;
      }
      staticHandler(req, res, next);
    })
    .catch(next);
});

app.use((req, res, next) => {
  if (req.method !== 'GET') {
    next();
    return;
  }
  ensureBuilt()
    .then((dir) => {
      if (dir) {
        const indexPath = path.join(dir, 'index.html');
        if (fs.existsSync(indexPath)) {
          res.setHeader('Cache-Control', 'no-cache');
          res.sendFile(indexPath, (err) => {
            if (err) {
              next(err);
            }
          });
          return;
        }
      }
      res.status(503).send('Application build not available.');
    })
    .catch(next);
});

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error('Unhandled server error:', err);
    if (!res.headersSent) {
      res.status(500).send('Internal server error.');
    }
  },
);

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

const server = app.listen(port, host, () => {
  console.log(
    `Server listening on http://${host}:${port} (cwd=${process.cwd()}, dist=${activeDistDir ?? 'on-demand'})`,
  );
});

const shutdown = () => {
  server.close(() => {
    process.exit(0);
  });
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
