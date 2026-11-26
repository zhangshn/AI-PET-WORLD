/**
 * Check compatibility before changing the journal mode, schema or metadata.
 * SQLite assigns user_version zero to a database that has yet to be initialized.
 * @param {import("node:sqlite").DatabaseSync} database
 * @param {string} errorCode
 */
export function readWritableStoreVersion(database, errorCode) {
  database.exec("PRAGMA busy_timeout = 5000")
  const version = database.prepare("PRAGMA user_version").get()?.user_version
  if (version !== 0 && version !== 1) throw new Error(errorCode)
  return version
}
