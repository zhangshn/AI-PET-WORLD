// Internal to the scheduled weather step. Its owner supplies the exclusive receipt
// writer and the exact reservation's ledger operation. This code never enrolls a
// service, acquires a lease, commits a Store transition or authorizes a retry.
export async function failWeatherStep(error, {submitted, managed, writeFailure, markFailed}) {
  const message = typeof error?.message === 'string' && error.message.length ? error.message : 'weather step failed'
  // Preserve the original error even when logging itself is unavailable.
  function secondary(operation, cause) {
    try { console.error('weather step ' + operation + ' incomplete', cause?.code ?? cause?.name ?? 'unknown') }
    catch { /* No third fallback may replace the worker's failure. */ }
  }

  try {
    await writeFailure({
      message, submitted, atUtc:new Date().toISOString(),
      owned:managed?.ownedReceipt ?? error?.ownedReceipt ?? null,
      stderr:error?.stderr ?? null, automaticRetries:0,
    })
  } catch (cause) {
    secondary('failure receipt', cause)
  }

  // The Store may already have committed. Only reconciliation of that exact
  // transaction can decide its outcome. Ambiguous submission is never a refund.
  if (submitted === false) {
    try {
      await markFailed(message.slice(0, 512))
    } catch (cause) {
      secondary('failure accounting', cause)
    }
  }
  throw error
}
