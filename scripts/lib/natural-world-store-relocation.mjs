// The first 31 committed transactions predate the workspace relocation. Their
// authenticated bodies contain the former absolute Store path. Recognize only
// these exact marker bytes on the original world's logical Store. All sidecars,
// events, receipts and transaction digests still pass the ordinary checks.
const preMigrationMarkerShaByTick = [
  '00a81ecb0f2b54afae1283151fe6a3a0843266b4b4980145599485228c6f66cd', // 0
  '0d692baf2040dd28e122aa6cdc98b85c73014435f3d72e8def43172b2a099733', // 1
  '65ae2c445f6f27f5a5691c90862eda83b5adfb0863b729ee12026afde7a0af81', // 2
  '275fd935869c34698f19b75192fa2ab5a077d860f0045d38b2dea8cb760412fc', // 3
  '8e754957edd0f72ea73b5748081c49ed77dc603eb5c60a5c2ceee5ef8c7e120e', // 4
  '0fc95b30d2224b7da80949acc18fd135430d9542dd80d5f4ddb2b42602c1591c', // 5
  'dd5a2453a9c8fee29d201bcaea1f3c64e54bf2e5b084d05c27d9813cf57a60ea', // 6
  '871fc1c98a4a43480d0578fd90f0ffd4bb54bf96a062c0a9a801c5553e74f4ac', // 7
  'b45b54576377fabf515bcc6705258038c93b22a2a314addb9d22ecfe4ee34175', // 8
  'c14091f637e45892afe2eee4e665e14f084338a11bb114d82f72b1096e4f1762', // 9
  '5131c5db4e1bc1efdb55f0bb7ec9dabaf69ec533e1c9e99b2a0db45f64c3a9a0', // 10
  'c5d066ee3f3a05cd1fb3eca84a7e7c440b5ce9d0c2ed068dade5cdf6974b6d20', // 11
  '1fecd86f839f6bacd52eaf6fbe5b52a5ffe59d77eba2016eba92727f960cdc24', // 12
  '53f10f8090475c99c0f367a3cc510bf189f4e61404c96251cc211081fb17bc36', // 13
  '38f8f48c55a0ff017ca850d7c49b89e4679e72f69d01eabc840ee5e6a0d21625', // 14
  'b5de13f1498e6461ad54088da23e4831396b2660d89c3ade6ae6095041186c5e', // 15
  'dfa3be8dcca739c5a3c67545b33f6824d4f646815734b6d59c42de44e1ade358', // 16
  '4eef0561eec557fcfb7a16f6b4dac548c581be411fbcfd7e984676698c8eb191', // 17
  'b1c23fa42f7dc0526df8fc40e213dce7766cca4305aee35597596df40290ac35', // 18
  'aa333bdf574a2d46708fca6d51a52f48f65090c62056f938d1ef3a721a96919d', // 19
  'bd9109bce5d8a3914e0491fd48661d629b3d9f009f374c390155774a91f48b80', // 20
  '8cc38176590c78a916296ac3ff5c799f00b65bf69192ec11726c1f6cb187d4d0', // 21
  '46d81ca1db4d2e3b79a6960437c733bcea544b8dd3802110f442f1050c03eafd', // 22
  '7bd18167c6da4f9b622b19d5650cc56e08ceda90655c4e541f2ead1979e754fd', // 23
  '65c795df783dadc5ef3cf39db3d3c6dd0cce89018b8e27073d3f9187370e7625', // 24
  '549bcdef0cd860a2427974fcda7debce1baf0ac1407107b54c0920c551bc7650', // 25
  'ccd3a39139eee4c3e83cc44d9e53a29c84a32c8aeab99d8f289f1241a56ba787', // 26
  'db61f6d39856a1571fb5c23a0c767532b85aec24c6a3b10e7ab0d15836eb1b11', // 27
  '5dce52caed9b6e85a9fd0f37b2f2e613f4ddf31529f3e1c378a846b26c3e142e', // 28
  '4164029e37072e10d3d990ce21841a52a71e0decc8cb08102c001c0c4a81da77', // 29
  '0c368943ea55f9a8181220afe6aa38177eef64c746f985cfe44d73c3b733fc46', // 30
]

const relocatedWorldStore = 'data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json'

export function isPreMigrationWorldCommit(logicalStore, tick, markerSha) {
  return logicalStore === relocatedWorldStore &&
    Number.isInteger(tick) && tick >= 0 && tick < preMigrationMarkerShaByTick.length &&
    markerSha === preMigrationMarkerShaByTick[tick]
}

// A sealed marker keeps the recordPath used in its original transaction ID.
export function isRelocatedCommittedWorldPath(currentPath, recordedPath, tick, markerSha) {
  return currentPath.replaceAll('\\', '/').toLowerCase() === 'd:/ai-pet-world/workspace/' + relocatedWorldStore &&
    recordedPath === ('F:/ai-pet-world/' + relocatedWorldStore).replaceAll('/', '\\') &&
    isPreMigrationWorldCommit(relocatedWorldStore, tick, markerSha)
}

// Each pair binds one original launch receipt and its terminal record.
const preMigrationWeatherCommandPairs = [
  'fce2b3eabd6b60213f80a2ea17cbfa122c07b0865586ac08772bfc959d3bd425', // 1
  '392eb01487ad27a9d36eb42757913d8005f762b049d3abb454f5572c82884220', // 2
  '1580813f954d82158534c315d129dc5abc2dce29262d6268e0a21974c8c2f9b2', // 3
  '3aad900e1452b7875e0588c945bcb5c9b1e8952ddd8581efea1b91c3e50dcd59', // 4
  'df268716f6e5aafaaf06620115d8e0b54f095d045c87364fc0e9cf2918251fd4', // 5
  '6e5cab975ec5b46575aa99373caae2f4f4c46567f4dc60c16dcf660feb097369', // 6
  '169455c1f58d64ec5b125df73ee91a2d33e97f9c37ef9e46615224eb3d3e0704', // 7
  '7ac75a3a65565f4148537ebe7f49fa3a21973b66ec09a7a7c5a4f108df66acc3', // 8
  '8a4bbb2b7a31fb15a3bf3f399333ed24111af22f48e8a4c676e0af3be2d18a86', // 9
  '576c1867e6316d3530a75d742c3fe2760fb75f7103cee5a298feb0b85e3c78e2', // 10
  'd6a4855b4ac8889dc329f7c5b37b2a2eba99bdecce5355dba0a10f4a787c5b6d', // 11
  '7bcc7d3f12238ad8972e88e5d97b682b64f9b9ef891a24ad2e5a3ea9523591f8', // 12
  '617b97a62b9c63ea5d56412e461535a036ba6f1d710cc7fb6ff95ed6042056b6', // 13
  '1acddff050463c7a719dc7cfe3a7acc3b2bc6932593d132704a0ef90f7f26800', // 14
]

export function preMigrationWeatherCommand(store, tick, markerSha, activation) {
  if (!isPreMigrationWorldCommit(store, tick, markerSha) || !Number.isInteger(activation)
    || activation < 1 || activation > preMigrationWeatherCommandPairs.length) return null
  return {recordedProjectRoot:'F:/ai-pet-world', receiptAndTerminalSha256:preMigrationWeatherCommandPairs[activation - 1]}
}
