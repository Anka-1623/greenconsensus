// Compiles GreenLedger.sol. Writes artifact.json (ABI + bytecode, for deploy and tests) and the ABI the web
// app and the Vercel function import. Both outputs are committed.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import solc from 'solc'

const at = (p) => fileURLToPath(new URL(p, import.meta.url))
const input = {
  language: 'Solidity',
  sources: { 'GreenLedger.sol': { content: readFileSync(at('GreenLedger.sol'), 'utf8') } },
  settings: {
    evmVersion: 'cancun',
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
  },
}
const out = JSON.parse(solc.compile(JSON.stringify(input)))
const problems = out.errors ?? []
for (const e of problems) console.error(e.formattedMessage)
if (problems.some((e) => e.severity === 'error')) process.exit(1)

const c = out.contracts['GreenLedger.sol'].GreenLedger
const artifact = { compiler: solc.version(), abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` }
writeFileSync(at('artifact.json'), `${JSON.stringify(artifact, null, 2)}\n`)
writeFileSync(
  at('../web/src/fuji/abi.ts'),
  `// contracts/compile.mjs üretir (GreenLedger.sol); elle düzenlenmez.\nexport const ledgerAbi = ${JSON.stringify(c.abi, null, 2)} as const\n`,
)
console.log(`derlendi: solc ${solc.version()}, ${c.evm.bytecode.object.length / 2} bayt`)
