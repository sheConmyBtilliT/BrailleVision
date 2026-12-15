/**
 * The only place the client talks to the API.
 *
 * Requests go to a relative /api path, which Vite proxies to the server in
 * development and which a production build serves from the same origin. That
 * keeps the client free of hard-coded hostnames.
 */

const TOKEN_KEY = 'braillevision.token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body ?? {};
  }
}

async function request(method, path, body) {
  const token = getToken();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Is it running?', 0);
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(payload.error ?? `Request failed (${res.status})`, res.status, payload);
  }
  return payload;
}

export const api = {
  get: (p) => request('GET', p),
  del: (p) => request('DELETE', p),
  post: (p, b) => request('POST', p, b),
  put: (p, b) => request('PUT', p, b),
  patch: (p, b) => request('PATCH', p, b),
};

/**
 * Send a photograph with a submission.
 *
 * FormData sets its own multipart content-type with a boundary, so the header
 * must not be set by hand here — doing so produces a body the server cannot
 * parse.
 */
export async function postImage(path, file, fields = {}) {
  const form = new FormData();
  if (file) form.append('image', file);
  for (const [k, v] of Object.entries(fields)) form.append(k, v);

  const token = getToken();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method: 'POST',
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: form,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Is it running?', 0);
  }
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(payload.error ?? `Request failed (${res.status})`, res.status, payload);
  }
  return payload;
}
