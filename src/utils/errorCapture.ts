export interface ClientRuntimeError {
  id: string;
  timestamp: number;
  source: 'window.onerror' | 'unhandledrejection' | 'console.error';
  message: string;
  stack?: string;
}

const MAX_CLIENT_ERRORS = 40;
const capturedErrors: ClientRuntimeError[] = [];
const listeners = new Set<() => void>();
let installed = false;

function pushError(entry: Omit<ClientRuntimeError, 'id' | 'timestamp'>) {
  capturedErrors.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    ...entry
  });
  if (capturedErrors.length > MAX_CLIENT_ERRORS) {
    capturedErrors.length = MAX_CLIENT_ERRORS;
  }
  listeners.forEach(fn => {
    try { fn(); } catch {}
  });
}

export function installGlobalErrorCapture() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (event) => {
    pushError({
      source: 'window.onerror',
      message: event.message || 'خطای اجرای جاوااسکریپت',
      stack: event.error?.stack || (event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined)
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const message = reason instanceof Error ? reason.message : String(reason || 'Unhandled Promise Rejection');
    const stack = reason instanceof Error ? reason.stack : undefined;
    pushError({
      source: 'unhandledrejection',
      message,
      stack
    });
  });

  const origConsoleError = console.error;
  console.error = (...args: any[]) => {
    try {
      const msg = args
        .map(a => (a instanceof Error ? a.message : typeof a === 'object' ? JSON.stringify(a) : String(a)))
        .join(' ')
        .slice(0, 1200);
      const errObj = args.find(a => a instanceof Error);
      pushError({
        source: 'console.error',
        message: msg,
        stack: errObj?.stack
      });
    } catch {}
    origConsoleError.apply(console, args);
  };
}

export function getCapturedClientErrors(): ClientRuntimeError[] {
  return [...capturedErrors];
}

export function clearCapturedClientErrors() {
  capturedErrors.length = 0;
  listeners.forEach(fn => {
    try { fn(); } catch {}
  });
}

export function subscribeClientErrors(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
