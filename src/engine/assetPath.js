const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

export function assetPath(path) {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_PATH}${clean}`;
}
