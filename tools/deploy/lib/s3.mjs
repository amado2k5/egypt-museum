// A small client for the S3 API of R2: read, write and delete one object, and the four calls of a multipart
// upload. Requests are signed with aws4fetch. It lists nothing: the manifest is the inventory (a list is a Class A
// operation, the kind that made islam.museum's R2 bill).
//
// Every call has a time limit and is tried again after a failure that may pass (a dropped connection, a time-out,
// an answer 408, 429 or 5xx). The pause doubles each time. No optional checksum header is sent: R2 does not accept
// the newer ones on every call. The payload hash of Signature V4 (x-amz-content-sha256) is sent when the caller
// knows it, so R2 itself refuses bytes that were damaged on the way.
//
// An error message never holds the endpoint (it contains the account id) or a credential: it names the call and the
// key, and gives the status and the error code of the answer.
import { AwsClient } from 'aws4fetch';
import { FinalError, sleep, withRetry } from './pool.mjs';

const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const xmlValue = (xml, tag) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1] ?? null;
const xmlEscape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The endpoint of an account's R2, or an error that does not repeat the value. */
export function r2Endpoint(accountId) {
  if (typeof accountId !== 'string' || !/^[0-9a-f]{32}$/.test(accountId)) throw new Error('CLOUDFLARE_ACCOUNT_ID is not set, or is not an account id (32 hexadecimal characters)');
  return `https://${accountId}.r2.cloudflarestorage.com`;
}

/**
 * `fetch` is replaced in tests by an S3 held in memory. `attempts`, `backoffMs` and `pause` shape the retries;
 * `timeoutMs` is the limit of one small call and `partTimeoutMs` the limit of one large body.
 */
export function createS3({ endpoint, bucket, accessKeyId, secretAccessKey, fetch: send = fetch, attempts = 5, backoffMs = 1000, pause = sleep, timeoutMs = 60_000, partTimeoutMs = 600_000, onRetry = () => {} }) {
  if (!accessKeyId || !secretAccessKey) throw new Error('R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY must be set');
  const aws = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto', retries: 0 });
  const urlOf = (key, query = '') => `${endpoint}/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}${query}`;

  /**
   * One call, with retries. `expect` lists the statuses that are an answer; any other is an error. With
   * `absentIsNull`, an answer that says "no such key" gives null.
   */
  function call(what, key, { method, query = '', headers = {}, body, expect = [200], absentIsNull = false, limit = timeoutMs }) {
    return withRetry(`${what} ${key}`, async () => {
      let response;
      try {
        const request = await aws.sign(urlOf(key, query), { method, headers, body });
        response = await send(request, { signal: AbortSignal.timeout(limit) });
      } catch (error) {
        // Never the address: it holds the account id.
        throw new Error(error.name === 'TimeoutError' || error.name === 'AbortError' ? `no answer within ${Math.round(limit / 1000)} s` : `the request did not complete (${error.cause?.code ?? error.name})`);
      }
      if (expect.includes(response.status)) return response;
      const text = await response.text().catch(() => '');
      const problem = `HTTP ${response.status}${xmlValue(text, 'Code') ? ` ${xmlValue(text, 'Code')}` : ''}`;
      // A missing object is an answer for a read; the caller decides what it means. A missing bucket is never that.
      if (response.status === 404 && absentIsNull && xmlValue(text, 'Code') === 'NoSuchKey') return null;
      if (RETRY_STATUS.has(response.status)) throw new Error(problem);
      throw new FinalError(`${what} ${key}: ${problem}`);
    }, { attempts, backoffMs, pause, onRetry });
  }

  return {
    bucket,
    /** The bytes of an object, or null when the object is not there. Any other failure is an error. */
    async getObject(key) {
      const response = await call('read', key, { method: 'GET', absentIsNull: true });
      return response ? new Uint8Array(await response.arrayBuffer()) : null;
    },
    /** Writes an object in one request. `sha256` is the hexadecimal SHA-256 of `bytes`, when it is known. */
    async putObject(key, bytes, { contentType, sha256 = null } = {}) {
      const headers = { 'content-type': contentType };
      if (sha256) headers['x-amz-content-sha256'] = sha256;
      const response = await call('write', key, { method: 'PUT', headers, body: bytes, limit: bytes.length > 8 * 1024 * 1024 ? partTimeoutMs : timeoutMs });
      await response.body?.cancel();
      return { etag: response.headers.get('etag') };
    },
    /** Deletes an object. An object that is already gone is not an error. */
    async deleteObject(key) {
      const response = await call('delete', key, { method: 'DELETE', expect: [200, 204, 404] });
      await response.body?.cancel();
    },
    async createMultipartUpload(key, { contentType } = {}) {
      const response = await call('start the upload of', key, { method: 'POST', query: '?uploads', headers: { 'content-type': contentType } });
      const id = xmlValue(await response.text(), 'UploadId');
      if (!id) throw new FinalError(`start the upload of ${key}: the answer names no upload`);
      return id;
    },
    async uploadPart(key, uploadId, partNumber, bytes, { sha256 = null } = {}) {
      const headers = sha256 ? { 'x-amz-content-sha256': sha256 } : {};
      const response = await call(`write part ${partNumber} of`, key, { method: 'PUT', query: `?partNumber=${partNumber}&uploadId=${encodeURIComponent(uploadId)}`, headers, body: bytes, limit: partTimeoutMs });
      await response.body?.cancel();
      const etag = response.headers.get('etag');
      if (!etag) throw new FinalError(`write part ${partNumber} of ${key}: the answer has no ETag`);
      return etag;
    },
    async completeMultipartUpload(key, uploadId, etags) {
      const body = `<CompleteMultipartUpload>${etags.map((etag, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${xmlEscape(etag)}</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
      const response = await call('finish the upload of', key, { method: 'POST', query: `?uploadId=${encodeURIComponent(uploadId)}`, headers: { 'content-type': 'application/xml' }, body });
      // S3 may answer 200 and still report an error in the body.
      const text = await response.text();
      if (/<Error>/.test(text)) throw new FinalError(`finish the upload of ${key}: ${xmlValue(text, 'Code') ?? 'the answer reports an error'}`);
    },
    /** Gives up a multipart upload, so that its parts are not kept (and billed). */
    async abortMultipartUpload(key, uploadId) {
      const response = await call('give up the upload of', key, { method: 'DELETE', query: `?uploadId=${encodeURIComponent(uploadId)}`, expect: [200, 204, 404] });
      await response.body?.cancel();
    },
  };
}
