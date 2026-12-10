import { useEffect, useState } from 'react';
import { getHealth } from '../services/api';
import { loadEngine } from '../services/wasm';

export interface Checks {
  backend: string;
  database: string;
  engine: string;
}

export function useStartupChecks(): Checks {
  const [c, setC] = useState<Checks>({ backend: 'checking…', database: 'checking…', engine: 'checking…' });

  useEffect(() => {
    getHealth()
      .then((h) => setC((p) => ({ ...p, backend: h.status, database: h.database })))
      .catch(() => setC((p) => ({ ...p, backend: 'unreachable', database: 'unknown' })));
    loadEngine()
      .then((e) => setC((p) => ({ ...p, engine: `v${e.version()} (2 + 3 = ${e.add(2, 3)})` })))
      .catch(() => setC((p) => ({ ...p, engine: 'not built (run npm run build:wasm)' })));
  }, []);

  return c;
}
