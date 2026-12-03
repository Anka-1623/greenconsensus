// End-to-end on a local chain (anvil, with Fuji's chain id): the contract, then the Vercel function in
// web/api/fuji.ts bundled exactly from source. Needs `npm install` in both contracts/ and web/.
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createPublicClient, createWalletClient, http, zeroHash } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { avalancheFuji } from 'viem/chains'

const here = fileURLToPath(new URL('.', import.meta.url))
const web = join(here, '../web')
const { abi, bytecode } = JSON.parse(readFileSync(join(here, 'artifact.json'), 'utf8'))

const require = createRequire(import.meta.url)
const anvilPkg = `@foundry-rs/anvil-${process.platform}-${process.arch === 'x64' ? 'amd64' : process.arch}`
const anvilBin = join(dirname(require.resolve(`${anvilPkg}/package.json`)), 'bin', 'anvil')

const port = await new Promise((ok) => {
  const s = createServer().listen(0, () => {
    const { port } = s.address()
    s.close(() => ok(port))
  })
})
const anvil = spawn(anvilBin, ['--port', String(port), '--chain-id', String(avalancheFuji.id), '--silent'], { stdio: 'inherit' })
process.on('exit', () => anvil.kill())
const url = `http://127.0.0.1:${port}`
const transport = http(url)
const pub = createPublicClient({ chain: avalancheFuji, transport, pollingInterval: 50 })
for (let i = 0; ; i++) {
  try {
    await pub.getChainId()
    break
  } catch (e) {
    if (i > 100) throw e
    await new Promise((r) => setTimeout(r, 100))
  }
}

const test = createWalletClient({ chain: avalancheFuji, transport })
const rpc = (method, params) => pub.request({ method, params })
const fund = (address) => rpc('anvil_setBalance', [address, '0xde0b6b3a7640000'])
const [owner, writer, stranger] = [0, 1, 2].map(() => privateKeyToAccount(generatePrivateKey()))
for (const a of [owner, writer, stranger]) await fund(a.address)

let n = 0
const ok = (name) => console.log(`  ✓ ${++n}. ${name}`)
const wait = (hash) => pub.waitForTransactionReceipt({ hash })
const h = () => `0x${randomBytes(32).toString('hex')}`

const deployHash = await test.deployContract({ account: writer, abi, bytecode, args: [owner.address, writer.address] })
const address = (await wait(deployHash)).contractAddress
const read = (functionName, args) => pub.readContract({ address, abi, functionName, args })
const send = async (account, functionName, args) => wait(await test.writeContract({ account, address, abi, functionName, args }))
const reverts = (account, functionName, args, error) =>
  assert.rejects(pub.simulateContract({ account, address, abi, functionName, args }), new RegExp(error))

assert.equal(await read('owner'), owner.address)
assert.equal(await read('writer'), writer.address)
ok('sahip ve yazıcı kurulumda atanır')

const three = [h(), h(), h()]
await reverts(owner, 'anchor', [three, [1n, 2n, 3n]], 'NotWriter')
await reverts(stranger, 'anchor', [three, [1n, 2n, 3n]], 'NotWriter')
ok('yazıcı olmayan (sahip dahil) yazamaz')

const r = await send(writer, 'anchor', [three, [1n, 2n, 3n]])
assert.equal(r.logs.length, 3)
const first = await read('anchoredAtMany', [[...three, h()]])
assert.ok(first.slice(0, 3).every((t) => t > 0n))
assert.equal(first[3], 0n)
assert.equal(await read('count'), 3n)
ok('toplu yazma: zaman, olay ve sayaç')

await rpc('evm_increaseTime', [60])
const again = await send(writer, 'anchor', [[three[0], zeroHash, three[0]], [1n, 0n, 1n]])
assert.equal(again.logs.length, 0)
assert.equal(await read('anchoredAt', [three[0]]), first[0])
assert.equal(await read('count'), 3n)
ok('tekrar ve sıfır özet atlanır; ilk kayıt zamanı değişmez')

await reverts(writer, 'anchor', [three, [1n]], 'LengthMismatch')
ok('uzunluk uyuşmazlığı reddedilir')

await reverts(writer, 'setWriter', [stranger.address], 'NotOwner')
await send(owner, 'setWriter', [stranger.address])
await reverts(writer, 'anchor', [[h()], [4n]], 'NotWriter')
await send(owner, 'setWriter', [writer.address])
ok('yazıcıyı yalnız sahip değiştirir')

const batch = Array.from({ length: 100 }, h)
const big = await send(writer, 'anchor', [batch, batch.map((_, i) => BigInt(i + 10))])
assert.equal(await read('count'), 103n)
ok(`100 blokluk istek: ${big.gasUsed} gaz`)

// ---- the Vercel function -------------------------------------------------------------------------------
const out = join(web, '.test-build', 'fuji-api')
execFileSync(join(web, 'node_modules/.bin/rolldown'), ['api/fuji.ts', '--dir', out, '--format', 'esm', '--platform', 'node'], { cwd: web, stdio: ['ignore', 'ignore', 'inherit'] })
const { default: api } = await import(pathToFileURL(join(out, 'fuji.js')).href)
const key = generatePrivateKey()
const apiWriter = privateKeyToAccount(key)

const call = async (init = {}) => {
  const res = await api.fetch(new Request('http://site.test/api/fuji', { ...init, headers: { host: 'site.test', ...init.headers } }))
  return { status: res.status, body: await res.json() }
}
const post = (blocks, headers = {}) =>
  call({ method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://site.test', ...headers }, body: JSON.stringify({ blocks }) })
const block = (height) => ({ height, hash: h().slice(2) })

delete process.env.FUJI_WRITER_KEY
process.env.FUJI_RPC_URL = url
process.env.FUJI_LEDGER_ADDRESS = address
assert.equal((await call()).body.enabled, false)
assert.equal((await post([block(1)])).status, 503)
ok('anahtar yoksa yazma kapalı')

process.env.FUJI_WRITER_KEY = key
assert.deepEqual((await call()).body, { enabled: true })
const items = [block(1), block(2)]
await fund(apiWriter.address)
const denied = await post(items)
assert.equal(denied.status, 503)
assert.match(denied.body.error, /yetkisi yok/)
ok('yetkisiz yazıcı açık bir mesajla reddedilir')

await send(owner, 'setWriter', [apiWriter.address])
await rpc('anvil_setBalance', [apiWriter.address, '0x0'])
const broke = await post(items)
assert.equal(broke.status, 503)
assert.match(broke.body.error, /test AVAX kalmadı/)
assert.ok(!JSON.stringify(broke.body).includes(key.slice(2)))
await fund(apiWriter.address)
ok('test parası bitince açık mesaj; yanıtta anahtar yok')

const done = await post(items)
assert.equal(done.status, 200)
assert.equal(done.body.written, 2)
assert.match(done.body.txHash, /^0x[0-9a-f]{64}$/)
assert.ok((await read('anchoredAtMany', [items.map((b) => `0x${b.hash}`)])).every((t) => t > 0n))
assert.deepEqual((await post(items)).body, { written: 0, txHash: null })
ok('yazar; ikinci basışta işlem göndermez')

const parallel = await Promise.all([post([block(5)]), post([block(6)]), post([block(7)])])
assert.deepEqual(parallel.map((p) => p.body.written), [1, 1, 1])
ok('aynı anda üç istek nonce çakışmadan yazılır')

assert.equal((await post([])).status, 400)
assert.equal((await post([{ height: 1, hash: 'xyz' }])).status, 400)
assert.equal((await post(Array.from({ length: 101 }, (_, i) => block(i + 1)))).status, 400)
assert.equal((await post([block(1)], { origin: 'https://baska.example' })).status, 403)
assert.equal((await post([block(1)], { 'content-type': 'text/plain' })).status, 415)
assert.equal((await call({ method: 'DELETE' })).status, 405)
ok('bozuk, büyük ve başka kaynaktan istekler reddedilir')

console.log(`\n${n} kontrol geçti`)
process.exit(0)
