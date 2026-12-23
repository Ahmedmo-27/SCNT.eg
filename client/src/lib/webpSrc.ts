/**
 * Small copy of a local catalogue PNG, or undefined when there is none.
 * The copies come from scripts/generate_webp.py; the build fails if one is missing.
 */
export function webpSrc(url: string | null | undefined): string | undefined {
  if (!url || !/^\/(Products|collections\/covers)\/[^?#]+\.png$/.test(url)) return undefined
  return url.replace(/\.png$/, '.webp').replace(/ /g, '%20')
}
