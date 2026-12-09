export const BACKEND_UNAVAILABLE = 'Mất kết nối Backend. Hệ thống chưa thể kết nối với máy chủ. Vui lòng kiểm tra kết nối mạng.';

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function requestHttp(fetcher: Fetcher, url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetcher(url, init);
  } catch (error) {
    if (error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')) {
      throw new Error(BACKEND_UNAVAILABLE, { cause: error });
    }
    throw error;
  }
}

type ErrorBody = {
  ok?: boolean;
  error?: string | { code?: unknown; message?: unknown };
  code?: unknown;
  reason?: unknown;
};

const nonempty = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined;

export async function readJson<T>(response: Response): Promise<T> {
  let body: unknown;
  let parsed = false;
  try {
    const text = await response.text();
    if (text.trim()) {
      body = JSON.parse(text);
      parsed = true;
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    if (response.ok && !(error instanceof SyntaxError)) {
      throw new HttpError(response.status, BACKEND_UNAVAILABLE);
    }
  }

  const result = body && typeof body === 'object' ? body as ErrorBody : undefined;
  if (!response.ok || result?.ok === false) {
    const detail = result?.error;
    const message = nonempty(typeof detail === 'string' ? detail : detail?.message) ?? nonempty(result?.reason);
    const code = nonempty(typeof detail === 'object' ? detail?.code : undefined) ?? nonempty(result?.code);
    if (!message && !code && response.status === 503) throw new HttpError(503, BACKEND_UNAVAILABLE);
    const label = message ?? (response.status === 401 ? 'Cần đăng nhập hoặc phiên đã hết hạn.'
      : response.status === 403 ? 'Bạn không có quyền thực hiện yêu cầu này.' : 'Yêu cầu bị từ chối.');
    throw new HttpError(response.status, `${response.status}: ${code ? code + ' ' : ''}${label}`);
  }
  if (!parsed && response.status !== 204 && response.status !== 205) {
    throw new HttpError(response.status, `${response.status}: Phản hồi Backend không phải JSON hợp lệ.`);
  }
  return body as T;
}

export async function json<T>(fetcher: Fetcher, path: string, init?: RequestInit): Promise<T> {
  return readJson<T>(await requestHttp(fetcher, path, init));
}
