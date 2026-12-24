/** A `tel:` link for a phone number from the server: digits and a leading +, or null when nothing callable is left. */
export function telLink(phone: string | null): string | null {
  if (!phone) return null
  const trimmed = phone.trim()
  const digits = trimmed.replace(/[^\d]/g, '')
  if (digits.length < 3) return null
  return `tel:${trimmed.startsWith('+') ? '+' : ''}${digits}`
}
