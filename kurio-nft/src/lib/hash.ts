/** Hash curto e estável (FNV-1a) para chaves/ids de apresentação; não é criptográfico. */
export function fnv(str: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0).toString(16).padStart(8, '0')
}
