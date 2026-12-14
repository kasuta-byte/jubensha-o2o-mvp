export function apiBaseUrl(configured?: string) {
  return (configured?.trim() || 'http://127.0.0.1:4000').replace(/\/+$/, '');
}

export function realtimeUrl(configured?: string) {
  return configured?.trim() || 'ws://127.0.0.1:8000/connection/websocket';
}

/** Only image fields are rewritten; messages and bundled /static assets keep their contents. */
export function normalizeMedia<T>(input: T, base: string): T {
  const mediaKeys = new Set(['cover', 'avatar', 'avatarUrl', 'backgroundImageUrl', 'logo', 'heroImage', 'images', 'url']);
  function visit(value: unknown, key = ''): unknown {
    if (typeof value === 'string' && mediaKeys.has(key)) {
      const relative = value.replace(/^https?:\/\/(?:127\.0\.0\.1|localhost):4000(?=\/uploads\/)/, '');
      return relative.startsWith('/uploads/') ? `${base}${relative}` : value;
    }
    if (Array.isArray(value)) return value.map(item => visit(item, key));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, visit(item, name)]));
    return value;
  }
  return visit(input) as T;
}
