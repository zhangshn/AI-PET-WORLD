import fs from 'node:fs'

// A one-inode change beyond Number.MAX_SAFE_INTEGER is visible only to a
// reader that keeps the bigint identity from both sides of the evidence read.
export async function withWorkFileIdentity(t, file, scenario, observe) {
  const { lstatSync, readFileSync } = fs
  let read = false
  const statMock = t.mock.method(fs, 'lstatSync', (target, options) => {
    const stat = lstatSync(target, options)
    if (target === file) {
      const inode = 9007199254740992n + (read && scenario === 'file-replaced' ? 1n : 0n)
      const device = 7n + (read && scenario === 'device-replaced' ? 1n : 0n)
      stat.ino = options?.bigint ? inode : Number(inode)
      stat.dev = options?.bigint ? device : Number(device)
    }
    return stat
  })
  let readMock
  try {
    readMock = t.mock.method(fs, 'readFileSync', (target, ...args) => {
      const bytes = readFileSync(target, ...args)
      if (target === file) read = true
      return bytes
    })
    return await observe()
  } finally {
    readMock?.mock.restore()
    statMock.mock.restore()
  }
}
