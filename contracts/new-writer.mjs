// Creates the writer wallet once and prints only its address. An existing key is never overwritten.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { KEY_FILE, readWriterKey } from './writer-key.mjs'

let key = readWriterKey()
if (!key) {
  key = generatePrivateKey()
  mkdirSync(dirname(KEY_FILE), { recursive: true, mode: 0o700 })
  writeFileSync(KEY_FILE, `FUJI_WRITER_KEY=${key}\n`, { mode: 0o600, flag: 'wx' })
  console.log(`yeni anahtar yazıldı: ${KEY_FILE}`)
}
console.log(`yazıcı cüzdan adresi: ${privateKeyToAccount(key).address}`)
