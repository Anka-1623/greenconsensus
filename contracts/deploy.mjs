// Deploys GreenLedger to Avalanche Fuji with the writer key, makes OWNER its owner and records the address in
// web/src/fuji/deployment.ts. Refuses any other chain.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createPublicClient, createWalletClient, formatEther, getAddress, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { avalancheFuji } from 'viem/chains'
import { readWriterKey } from './writer-key.mjs'

const at = (p) => fileURLToPath(new URL(p, import.meta.url))
const OWNER = getAddress(process.env.FUJI_OWNER ?? '0x818f722f3CE772aD45C8A3375a2a70ccE360Fe61')
const { abi, bytecode } = JSON.parse(readFileSync(at('artifact.json'), 'utf8'))

const key = readWriterKey()
if (!key) throw new Error('yazıcı anahtarı yok: önce `npm run new-writer`')
const account = privateKeyToAccount(key)
const transport = http(process.env.FUJI_RPC_URL)
const pub = createPublicClient({ chain: avalancheFuji, transport })
const wallet = createWalletClient({ account, chain: avalancheFuji, transport })

const chainId = await pub.getChainId()
if (chainId !== avalancheFuji.id) throw new Error(`beklenen zincir ${avalancheFuji.id} (Fuji), gelen ${chainId}`)
const balance = await pub.getBalance({ address: account.address })
console.log(`yazıcı ${account.address} · bakiye ${formatEther(balance)} AVAX · sahip ${OWNER}`)
if (balance === 0n) throw new Error('yazıcı cüzdanda test AVAX yok: faucet’ten bu adrese gönderin')

const hash = await wallet.deployContract({ abi, bytecode, args: [OWNER, account.address] })
console.log(`gönderildi: ${hash}`)
const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 })
if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('kurulum işlemi başarısız')
const address = getAddress(receipt.contractAddress)

const read = (functionName) => pub.readContract({ address, abi, functionName })
if ((await read('owner')) !== OWNER || (await read('writer')) !== account.address) throw new Error('sahip/yazıcı beklenen değil')

const file = at('../web/src/fuji/deployment.ts')
const next = readFileSync(file, 'utf8')
  .replace(/address: '[^']*'/, `address: '${address}'`)
  .replace(/deployTx: '[^']*'/, `deployTx: '${hash}'`)
  .replace(/owner: '[^']*'/, `owner: '${OWNER}'`)
writeFileSync(file, next)
console.log(`sözleşme: ${address}\ngaz: ${receipt.gasUsed} · web/src/fuji/deployment.ts güncellendi`)
