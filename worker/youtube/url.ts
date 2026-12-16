// InnerTube sometimes returns protocol-relative image URLs; the browser blocks them over http.
export function httpsUrl(url: string | undefined): string | null {
  if (!url) return null;
  return url.startsWith("//") ? `https:${url}` : url;
}
