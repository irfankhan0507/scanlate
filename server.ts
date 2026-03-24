import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import { createServer as createViteServer } from 'vite';

dotenv.config({ path: path.join(process.cwd(), '.env.local') });
dotenv.config();

const app = express();
app.use(express.json({ limit: '50mb' }));

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      error: 'Captured image is too large. Please keep the ID card centered and try again.',
    });
  }
  return next(err);
});

const DATA_FILE = path.join(process.cwd(), 'attendance.json');
const OCR_BASE_URL = process.env.OCR_BASE_URL || 'http://127.0.0.1:5000';
const OCR_HEALTH_URL = `${OCR_BASE_URL}/health`;
const OCR_SCAN_URL = `${OCR_BASE_URL}/scan`;
const OCR_AUTO_START = process.env.OCR_AUTO_START !== 'false';
const OCR_LOG_LIMIT = 20;

let ocrProcess: ChildProcessWithoutNullStreams | null = null;
let ocrStartPromise: Promise<void> | null = null;
const ocrLogs: string[] = [];

const addOcrLog = (chunk: Buffer, source: 'stdout' | 'stderr') => {
  const lines = chunk
    .toString()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const entry = `[${source}] ${line}`;
    ocrLogs.push(entry);
    if (ocrLogs.length > OCR_LOG_LIMIT) {
      ocrLogs.shift();
    }
    console.log(`[ocr] ${line}`);
  }
};

const getOcrDiagnostics = () =>
  ocrLogs.length ? ` Recent OCR logs: ${ocrLogs.join(' | ')}` : '';

const getOcrFriendlyError = () => {
  const joined = ocrLogs.join(' ');
  if (joined.includes('EasyOCR is not installed')) {
    return 'EasyOCR is not installed for the OCR backend. Activate your venv and run: pip install easyocr opencv-python pyzbar numpy flask';
  }
  if (joined.includes('Python 3.10 or 3.11 required')) {
    return 'Python 3.10 or 3.11 is required for EasyOCR. Install 3.10 or 3.11 and recreate the venv.';
  }
  return null;
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isOcrHealthy = async (timeoutMs = 1200) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(OCR_HEALTH_URL, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
};

const resolvePythonCandidates = (): Array<[string, string[]]> => {
  const candidates: Array<[string, string[]]> = [];

  const envPython = process.env.OCR_PYTHON;
  if (envPython && fs.existsSync(envPython)) {
    candidates.push([envPython, ['app.py']]);
  }

  const venvPythonWin = path.join(process.cwd(), 'venv', 'Scripts', 'python.exe');
  const venvPythonWinAlt = path.join(process.cwd(), '.venv', 'Scripts', 'python.exe');
  const venvPythonPosix = path.join(process.cwd(), 'venv', 'bin', 'python');
  const venvPythonPosixAlt = path.join(process.cwd(), '.venv', 'bin', 'python');

  if (fs.existsSync(venvPythonWin)) candidates.push([venvPythonWin, ['app.py']]);
  if (fs.existsSync(venvPythonWinAlt)) candidates.push([venvPythonWinAlt, ['app.py']]);
  if (fs.existsSync(venvPythonPosix)) candidates.push([venvPythonPosix, ['app.py']]);
  if (fs.existsSync(venvPythonPosixAlt)) candidates.push([venvPythonPosixAlt, ['app.py']]);

  if (process.platform === 'win32') {
    candidates.push(['py', ['-3.11', 'app.py']]);
    candidates.push(['py', ['-3.10', 'app.py']]);
    candidates.push(['py', ['-3', 'app.py']]);
    candidates.push(['python', ['app.py']]);
  } else {
    candidates.push(['python3.11', ['app.py']]);
    candidates.push(['python3.10', ['app.py']]);
    candidates.push(['python3', ['app.py']]);
    candidates.push(['python', ['app.py']]);
  }

  return candidates;
};

const spawnOcrProcess = async () => {
  const pythonCandidates = resolvePythonCandidates();

  for (const [command, args] of pythonCandidates) {
    const started = await new Promise<boolean>((resolve) => {
      const child = spawn(command, args, {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PYTHONUNBUFFERED: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let settled = false;
      const finish = (ok: boolean) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };

      child.once('error', () => finish(false));
      child.once('spawn', () => {
        ocrProcess = child;

        child.stdout.on('data', (chunk: Buffer) => addOcrLog(chunk, 'stdout'));
        child.stderr.on('data', (chunk: Buffer) => addOcrLog(chunk, 'stderr'));

        child.once('exit', (code, signal) => {
          if (ocrProcess?.pid === child.pid) {
            ocrProcess = null;
          }
          const reason = `[process] OCR backend exited (code=${code ?? 'null'}, signal=${signal ?? 'null'})`;
          ocrLogs.push(reason);
          if (ocrLogs.length > OCR_LOG_LIMIT) {
            ocrLogs.shift();
          }
        });

        finish(true);
      });
    });

    if (started) {
      console.log(`[ocr] Started OCR backend using '${command} ${args.join(' ')}'`);
      return true;
    }
  }

  return false;
};

const ensureOcrRunning = async () => {
  if (await isOcrHealthy()) {
    return;
  }

  if (!OCR_AUTO_START) {
    throw new Error(`OCR backend is not reachable at ${OCR_BASE_URL}. Start Flask manually.`);
  }

  if (!ocrStartPromise) {
    ocrStartPromise = (async () => {
      if (!ocrProcess) {
        const started = await spawnOcrProcess();
        if (!started) {
          throw new Error(
            'Could not start OCR backend automatically. Install Python and run \'python app.py\'.'
          );
        }
      }

      const timeoutMs = 120000;
      const startedAt = Date.now();
      while (Date.now() - startedAt < timeoutMs) {
        if (await isOcrHealthy()) {
          return;
        }
        await delay(500);
      }

      const friendly = getOcrFriendlyError();
      throw new Error(
        friendly ??
          `OCR backend did not become ready at ${OCR_BASE_URL}. Ensure dependencies are installed (flask, easyocr, opencv-python, pyzbar, numpy and ZBar). First-time EasyOCR setup may take up to a couple of minutes.${getOcrDiagnostics()}`
      );
    })().finally(() => {
      ocrStartPromise = null;
    });
  }

  await ocrStartPromise;
};

// Initialize data file
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, JSON.stringify([]));
}

const getRecords = () => JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
const saveRecords = (records: any) => fs.writeFileSync(DATA_FILE, JSON.stringify(records, null, 2));

app.get('/api/attendance', (req, res) => {
  res.json(getRecords());
});

app.post('/api/attendance', (req, res) => {
  const newRecord = { ...req.body, id: Date.now().toString() };
  const records = getRecords();

  // Check for duplicate attendance on the same day
  const isDuplicate = records.some((record: any) =>
    record.registerNumber === newRecord.registerNumber &&
    record.date === newRecord.date
  );

  if (isDuplicate) {
    return res.status(409).json({ error: 'Attendance already marked for today' });
  }

  records.push(newRecord);
  saveRecords(records);
  res.json(newRecord);
});

app.post('/api/scan', async (req, res) => {
  try {
    await ensureOcrRunning();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'OCR backend unavailable';
    return res.status(503).json({ error: message });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);

  try {
    const ocrRes = await fetch(OCR_SCAN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body ?? {}),
      signal: controller.signal,
    });

    const body = await ocrRes.text();
    res.status(ocrRes.status);
    res.type(ocrRes.headers.get('content-type') || 'application/json');
    return res.send(body);
  } catch (err) {
    const message = err instanceof Error && err.name === 'AbortError'
      ? 'OCR request timed out. Try again with the ID card closer to the camera.'
      : `OCR backend request failed.${getOcrDiagnostics()}`;
    return res.status(502).json({ error: message });
  } finally {
    clearTimeout(timeout);
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Disable dedicated HMR websocket port to avoid "Port 24678 is already in use".
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const START_PORT = Number(process.env.PORT || 3000);

  const listenWithFallback = (port: number) => {
    const server = app.listen(port, '0.0.0.0');

    server.once('listening', () => {
      console.log(`Server running on http://localhost:${port}`);
      if (OCR_AUTO_START) {
        void ensureOcrRunning().catch((err) => {
          const message = err instanceof Error ? err.message : String(err);
          console.warn(`[ocr] ${message}`);
        });
      }
    });

    server.once('error', (err: any) => {
      if (err?.code === 'EADDRINUSE') {
        const nextPort = port + 1;
        console.warn(`[server] Port ${port} is busy, retrying on ${nextPort}...`);
        listenWithFallback(nextPort);
        return;
      }
      throw err;
    });
  };

  listenWithFallback(START_PORT);
}

startServer();
