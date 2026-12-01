import { imageTypes, limits } from './config.js';

export async function compress(file) {
  if (!imageTypes.includes(file.type) || file.size > limits.sourceImageBytes) throw new Error('20MB 이하의 JPG, PNG, WebP 이미지를 선택해주세요.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const edge = Math.max(bitmap.width, bitmap.height);
    for (const [size, quality] of [[limits.imageEdge, .85], [1200, .78], [850, .72]]) {
      const scale = Math.min(1, size / edge);
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d', { alpha: false }).drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
      if (blob?.type === 'image/webp' && blob.size <= limits.imageBytes) return blob;
    }
    throw new Error('이미지를 2MB 이하의 WebP로 변환하지 못했습니다.');
  } finally { bitmap.close(); }
}

export function uploadWebp(path, blob, access, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', path);
    xhr.setRequestHeader('Content-Type', 'image/webp');
    xhr.setRequestHeader('Authorization', 'Bearer ' + access);
    xhr.timeout = 20000;
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(Math.round(100 * event.loaded / event.total));
    };
    const failure = () => reject(new Error('사진 업로드에 실패했습니다. 연결을 확인한 뒤 다시 시도해주세요.'));
    xhr.onerror = xhr.ontimeout = xhr.onabort = failure;
    xhr.onload = () => {
      try {
        const result = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(result);
        else reject(new Error(result.error || '사진 업로드에 실패했습니다.'));
      } catch { failure(); }
    };
    xhr.send(blob);
  });
}
