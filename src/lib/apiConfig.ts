const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');

export const ANALYZE_ENDPOINT = API_BASE ? `${API_BASE}/analyze` : '/api/analyze';
export const EXAMPLES_ENDPOINT = API_BASE ? `${API_BASE}/examples` : '/api/examples';
