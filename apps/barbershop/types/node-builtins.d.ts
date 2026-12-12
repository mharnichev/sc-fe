declare module 'node:fs/promises' {
  export function utimes(path: URL, atime: Date, mtime: Date): Promise<void>
}
