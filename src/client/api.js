/**
 * The page's single call site back to the Host.
 *
 * Everything goes through the authenticated `/api` carrier the shell already
 * owns, so the page works wherever the GUI does — including a Desktop shell that
 * carries `/api` over IPC instead of HTTP. Failures come back as the carrier's
 * `{ok:false,error}` result and are rethrown as `Error`s carrying the Host's code,
 * which is what lets the UI say "no model route" instead of "request failed".
 */

const CHANNEL = '/api';
const ENDPOINT = 'docindex-lite';

/** @param {(op: string, payload?: object, signal?: AbortSignal) => Promise<any>} call */
export function createApi(connection) {
  return async function call(op, payload = {}, signal) {
    if (!connection?.rpc?.call) {
      throw withCode(new Error('DocIndex: this page has no Host connection.'), 'transport/unavailable');
    }
    const result = await connection.rpc.call(CHANNEL, ENDPOINT, { method: op, payload }, signal);
    if (result?.ok === true) return result.value;
    const message = result?.error?.message || `DocIndex "${op}" failed.`;
    throw withCode(new Error(message), result?.error?.code || 'docindex/internal');
  };
}

function withCode(error, code) {
  error.code = code;
  return error;
}

/**
 * Bytes → base64, in chunks.
 *
 * `String.fromCharCode(...bytes)` with a 20 MB typed array overflows the argument
 * list and dies in the browser, so the conversion runs in fixed slices.
 */
export function toBase64(bytes) {
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** True for the failures that are the user's to fix, not the page's. */
export function isActionable(error) {
  return (
    error?.code === 'docindex/no-model' ||
    error?.code === 'docindex/unsupported' ||
    error?.code === 'docindex/too-large' ||
    error?.code === 'docindex/busy'
  );
}
