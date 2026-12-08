import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Exports a generated CSV, HTML, or XLSX file safely on both Web browsers
 * (Blob download) and Capacitor Android/iOS WebViews (Filesystem + Share sheet).
 */
export async function exportFileCrossPlatform(params: {
  fileName: string;
  mimeType: string;
  content: string | Uint8Array;
  dialogTitle?: string;
}): Promise<boolean> {
  const { fileName, mimeType, content, dialogTitle } = params;

  if (Capacitor.isNativePlatform()) {
    try {
      const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const writeResult =
        typeof content === 'string'
          ? await Filesystem.writeFile({
              path: safeName,
              data: content,
              directory: Directory.Cache,
              encoding: Encoding.UTF8,
            })
          : await Filesystem.writeFile({
              path: safeName,
              data: uint8ToBase64(content),
              directory: Directory.Cache,
            });

      await Share.share({
        title: dialogTitle || safeName,
        url: writeResult.uri,
        dialogTitle: dialogTitle || 'Export Report',
      });
      return true;
    } catch {
      return false;
    }
  }

  if (
    typeof document !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    try {
      const blobPart: BlobPart =
        typeof content === 'string'
          ? content
          : new Uint8Array(content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength)) as BlobPart;
      const blob = new Blob([blobPart], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
