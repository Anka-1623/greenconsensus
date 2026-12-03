// Where the writer key lives: an environment variable, or a file outside the repository that only this user
// can read. The key is a throwaway for the test network and is never printed.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const KEY_FILE = join(homedir(), '.config', 'greenconsensus', 'fuji-writer.env')

export function readWriterKey() {
  if (process.env.FUJI_WRITER_KEY) return process.env.FUJI_WRITER_KEY.trim()
  try {
    const m = /^FUJI_WRITER_KEY=(0x[0-9a-fA-F]{64})\s*$/m.exec(readFileSync(KEY_FILE, 'utf8'))
    return m ? m[1] : null
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}
