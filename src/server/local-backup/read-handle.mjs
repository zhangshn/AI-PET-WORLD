import { ModuleError } from './contracts.mjs'
export { withReadHandle } from '../read-handle.mjs'

export function readModuleError(error, missingCode, unavailableCode) {
  if (error instanceof ModuleError) return error
  const first = error instanceof AggregateError ? error.errors[0] : error
  const failure = new ModuleError(
    first instanceof ModuleError ? first.message : first?.code === 'ENOENT' ? missingCode : unavailableCode,
    first instanceof ModuleError ? first.status : 503,
  )
  Object.defineProperty(failure, 'cause', { value: error, configurable: true })
  return failure
}
