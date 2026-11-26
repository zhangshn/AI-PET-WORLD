import fs from 'node:fs'

// Keep a read failure and a close failure observable in their original order.
export function withReadHandle(file, read) {
  const fd = fs.openSync(file, 'r'), errors = []
  let result
  try { result = read(fd) } catch (error) { errors.push(error) }
  try { fs.closeSync(fd) } catch (error) { errors.push(error) }
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1) throw new AggregateError(errors, 'Read and close failed', { cause: errors[0] })
  return result
}
