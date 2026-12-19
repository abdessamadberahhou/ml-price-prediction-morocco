const origin = import.meta.env.VITE_API_ORIGIN || '';

export function apiUrl(path) {
  return origin ? new URL(path, origin).href : path;
}
