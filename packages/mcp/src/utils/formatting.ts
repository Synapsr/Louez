/**
 * Format a monetary amount in EUR.
 * Uses a standard English format (€25.00) for consistent LLM consumption.
 */
export function formatCurrency(amount: string | number): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount
  return new Intl.NumberFormat('en-IE', {
    style: 'currency',
    currency: 'EUR',
  }).format(num)
}

/**
 * Format a reservation status for display.
 * Returns the English status with first letter capitalized.
 */
export function formatStatus(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1)
}
