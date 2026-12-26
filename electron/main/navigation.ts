export function isAppPage(url: string, entry: string): boolean {
  return url.split('#', 1)[0] === entry
}
