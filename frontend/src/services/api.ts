const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export interface HealthResponse {
  status: string;
  database: string;
  timestamp: string;
}

export async function getHealth(): Promise<HealthResponse> {
  const res = await fetch(`${BASE}/api/v1/health`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
