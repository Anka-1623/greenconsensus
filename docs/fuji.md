# Anchoring records on Avalanche Fuji

[← README](../README.md) · [Consensus](consensus.md#the-ledger) · [Running](running.md)

While the site is open, SHA-256 hashes of the simulated blocks are written **automatically** to Fuji, Avalanche's test network (C-Chain, chain ID 43113). Nobody has to press anything. The history that is already there when the page opens is included.

## The deployed contract (3 December 2026)

| | |
|:--|:--|
| Contract | [`0x0A09643843E97a416597eB15a098177133A062c2`](https://build.avax.network/explorer/fuji/c-chain/address/0x0A09643843E97a416597eB15a098177133A062c2) |
| Deployment transaction | [`0x123dd360…08fc4c`](https://build.avax.network/explorer/fuji/c-chain/tx/0x123dd36016ece61f2f3b2f7fa5373a2a66c35358f19b39e4b83b6338ba08fc4c) (438,337 gas) |
| First write | [`0xa8789639…320464`](https://build.avax.network/explorer/fuji/c-chain/tx/0xa8789639e7eab083156f0c1f15181ee6433fbcc43be418ad3ed7748376320464): 54 blocks |

**Measured once (3 December, from a local machine):** the 54-block transaction used 1,406,383 gas at 160 wei, a fee of about 0.000000000225 AVAX; 3.3 s from request to confirmation. Gas price varies; this is not a benchmark.

## What is written, and what it means

- Only the **block hash** and block number go on chain. No household data, no addresses, no kWh values.
- Simulated blocks do **not** become Avalanche blocks. Their hashes are stored by a Fuji transaction and confirmed by Avalanche's own consensus. This project's PBFT ↔ GreenConsensus experiment does **not** run on Fuji.
- "✓ Fuji" means this hash has been on chain, unchanged, since the time shown. It does not show that the underlying data is correct.
- Fuji is a test network: no monetary value and no guarantee of permanence.
- A hash covers the block number, simulated time, previous hash and the transfers. The **54 blocks** that exist when the page opens (00:00–13:40) are the same for every visitor, so if one visitor has written them, another sees them as anchored. **Blocks produced later differ between visitors**, because the engine advances by real elapsed time. Each open page writes its own new blocks; reloading does not recreate them. (Checked on the live site on 3 December: a new visitor saw only #1–#54 marked.)

## Is a wallet needed?

There are two separate addresses.

| Address | Purpose | Who holds the private key |
|:--|:--|:--|
| **Owner** `0x818f722f3CE772aD45C8A3375a2a70ccE360Fe61` | can only replace the writer | the owner's own wallet. **Not needed** for setup or daily use, and never shared |
| **Writer** (a test wallet created for this job) | deploys the contract, writes hashes, pays gas | `~/.config/greenconsensus/fuji-writer.env` (local only) and a Vercel environment variable |

So yes, one wallet is needed: the writer. It should hold **test AVAX only**. Visitors need no wallet.

## The parts

```mermaid
flowchart LR
  B["Browser<br/>Rust engine (wasm)<br/>block hashes"] -- "POST /api/fuji" --> F["Vercel function<br/>web/api/fuji.ts<br/>writer key"]
  F -- "anchor(hashes)" --> C["GreenLedger contract<br/>on Fuji"]
  B -- "anchoredAtMany (read)" --> C
```

Reading goes straight to Fuji's public RPC, so the "on chain" mark does not depend on trusting our server.

**When it writes** ([`useAutoAnchor.ts`](../web/src/fuji/useAutoAnchor.ts)): whichever screen is open, including the phone view, the page looks for new blocks and sends the missing ones, oldest first, in one transaction. There are at least 10 s between writes (no pause while more than 100 blocks are waiting). After an error it retries 15–20 s later. Nothing is sent while the tab is hidden, or when the simulation is paused and everything is already written. The ledger page only shows the status.

| File | Contents |
|:--|:--|
| `contracts/GreenLedger.sol` | the contract |
| `contracts/*.mjs` | compile, create a key, deploy, test |
| `web/src/fuji/deployment.ts` | contract address (written by the deploy script) |
| `web/src/fuji/client.ts` · `web/src/console/FujiPanel.tsx` | reading, write requests, interface |
| `web/api/fuji.ts` | the Vercel function |

## Setup (once)

```bash
# 1. Tools
cd web && npm install && cd ../contracts && npm install

# 2. Writer wallet (the key is never printed; an existing one is kept and only its address shown)
npm run new-writer

# 3. Test AVAX: send some to the writer address (0.003 AVAX is plenty)
#    https://build.avax.network/console/primary-network/faucet
#    If the faucet's daily limit is hit, use another Fuji faucet or send from your own wallet.
#    Tokens such as LINK do not help: gas needs native AVAX.

# 4. Deploy the contract (updates web/src/fuji/deployment.ts; commit it)
#    Already done for this repository; repeat only if you want a new contract.
npm run deploy

# 5. Add the key to Vercel as a secret
cd ../web
sed -n 's/^FUJI_WRITER_KEY=//p' ~/.config/greenconsensus/fuji-writer.env | tr -d '\n' \
  | vercel env add FUJI_WRITER_KEY production --sensitive

# 6. Publish (with main up to date and clean)
vercel deploy --prod
```

A new deployment is required after adding the variable. For writing from preview deployments, repeat step 5 for `preview`.

**Check:** on the site, the ledger panel should say it is writing automatically and blocks should show ✓ Fuji; at 600× speed the "last transaction" link should open in the explorer.

## Maintenance

- **Out of test AVAX:** the panel says the writer wallet is empty; send more to the address.
- **Key lost or leaked:** create a new key, call `setWriter(newAddress)` from the owner wallet (or redeploy), then update the Vercel variable.
- **Turn writing off:** delete `FUJI_WRITER_KEY` on Vercel and redeploy.

## Known limits

- Every open page sends transactions by itself (about every 15 s at 60× speed), so spending grows with visitors. Test AVAX can run out, much faster if Fuji's gas price rises (there is no price cap).
- With many visitors at once, requests queue and may hit the rate limit (60 transactions per minute per instance) or a nonce clash; the page retries. No load test with many visitors was done.
- Blocks not yet written when a page closes stay unwritten.
- `POST /api/fuji` is public: anyone who opens the site (or a script) can spend the test funds and add meaningless hashes. No real value is at risk and checking genuine hashes is unaffected. A real product needs authentication.
- One transaction carries at most 100 blocks. In a local test, 100 blocks used about 2.55 million gas.
- Only the **last 200 blocks** are listed; if Fuji is unreachable for a long time, blocks that drop off the list are never written.
- In server mode (Docker/Railway) there is no `/api/fuji`: reading works, writing is off.
- A real product would anchor one batch root (a Merkle root) per period, which is far cheaper than every block.

## Test

```bash
cd contracts && npm test   # contract + Vercel function on a local chain (anvil), 13 checks
```
