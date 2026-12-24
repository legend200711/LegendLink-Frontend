/**
 * Android app support (Capacitor). The Android app opens the live website, so this code ships
 * with the site and only takes effect inside the app. Browsers keep their usual behaviour.
 *
 * Android's in-app web view ignores `<a download>` and has no Web Share API, so saving and
 * sharing files go through native plugins there.
 */
import { Capacitor } from '@capacitor/core';

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

const FOLDER = 'Legends Hangout';

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error ?? new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
}

const safeName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, '_') || `legends-${Date.now()}`;

/** Saves a file in the device's Documents/Legends Hangout folder. Returns where it went. */
export async function saveFileNative(file: File): Promise<string> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const path = `${FOLDER}/${Date.now()}-${safeName(file.name)}`;
  await Filesystem.writeFile({ path, data: await toBase64(file), directory: Directory.Documents, recursive: true });
  return `Documents/${FOLDER}`;
}

/** Opens Android's share sheet for a file (send it, or save it to Photos or Files). */
export async function shareFileNative(file: File, title: string): Promise<void> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const written = await Filesystem.writeFile({ path: `share/${safeName(file.name)}`, data: await toBase64(file), directory: Directory.Cache, recursive: true });
  await Share.share({ title, files: [written.uri], dialogTitle: title });
}

/** Saves through the native app, or with a normal browser download. Returns the toast text. */
export async function saveFile(file: File, url: string, browserMessage: string): Promise<string> {
  if (isNativeApp()) return `Saved to ${await saveFileNative(file)}.`;
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return browserMessage;
}

/** User closed the share sheet: not an error. */
export const shareCancelled = (err: unknown) =>
  (err instanceof DOMException && err.name === 'AbortError') || /cancel/i.test(String((err as { message?: string })?.message ?? ''));
