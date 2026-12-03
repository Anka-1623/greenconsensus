// Fuji'deki GreenLedger kurulumu. `contracts/deploy.mjs` doldurur; adres boşsa sözleşme henüz kurulmamıştır.
export const FUJI: { address: string; deployTx: string; owner: string } = {
  address: '',
  deployTx: '',
  owner: '0x818f722f3CE772aD45C8A3375a2a70ccE360Fe61',
}

export const EXPLORER = 'https://build.avax.network/explorer/fuji/c-chain'

/** One request (and one transaction) carries at most this many ledger blocks. */
export const MAX_BLOCKS = 100
