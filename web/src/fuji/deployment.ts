// Fuji'deki GreenLedger kurulumu. `contracts/deploy.mjs` doldurur; adres boşsa sözleşme henüz kurulmamıştır.
export const FUJI: { address: string; deployTx: string; owner: string } = {
  address: '0x0A09643843E97a416597eB15a098177133A062c2',
  deployTx: '0x123dd36016ece61f2f3b2f7fa5373a2a66c35358f19b39e4b83b6338ba08fc4c',
  owner: '0x818f722f3CE772aD45C8A3375a2a70ccE360Fe61',
}

export const EXPLORER = 'https://build.avax.network/explorer/fuji/c-chain'

/** One request (and one transaction) carries at most this many ledger blocks. */
export const MAX_BLOCKS = 100
