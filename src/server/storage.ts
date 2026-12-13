import path from 'node:path';

export function localFilePath(filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return null;
  }
  const clean = path.basename(filename);
  const baseDir = path.resolve(process.cwd(), 'uploads', 'properties');
  const fullPath = path.resolve(baseDir, clean);
  if (!fullPath.startsWith(baseDir)) {
    return null;
  }
  return fullPath;
}
