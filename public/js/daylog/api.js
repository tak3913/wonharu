export async function request(path, { method = 'GET', body, access = window.daylogAuth?.token(), signal } = {}) {
  const headers = access ? { Authorization: 'Bearer ' + access } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch('/api/daylog' + path, {
      method, headers, signal, body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('네트워크에 연결하지 못했습니다. 연결을 확인한 뒤 다시 시도해주세요.');
  }
  if (response.status === 204) return;
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || '요청을 처리하지 못했습니다.'), { status: response.status });
  return result;
}
