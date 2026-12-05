import assert from "node:assert/strict"
import { createHash, generateKeyPairSync, sign } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  authorizationBinding,
  canonicalJson,
  consumeOwnerAuthorization,
  OwnerAuthorizationCoreError,
  verifyOwnerAuthorization,
} from "../src/server/project-owner-authorization-core.mjs"

const root = process.cwd()
const routeRoot = path.join(root, "src", "app", "api")
const allowedReadOnlyMutationHandlers = new Set([
  "src/app/api/ziwei/full-chart/route.ts",
])
const expectedAuthorizedRoutes = new Map([
  ["src/app/api/ai-painter/original-images/[categoryId]/[recordId]/owner-review/route.ts", "ai_painter.original_image.owner_review"],
])
const playerSessionRoute = "src/app/api/world/player-session/route.ts"
const localOperatorRoutes = new Set([
  "src/app/api/ai-console/control/commands/route.ts",
  "src/app/api/ai-console/control/capabilities/route.ts",
  "src/app/api/ai-console/control/reviews/route.ts",
  "src/app/api/ai-console/control/runtime/route.ts",
  "src/app/api/ai-console/control/tasks/route.ts",
  "src/app/api/ai-console/control/training/route.ts",
  "src/app/api/ai-console/control/world/route.ts",
  "src/app/api/world/create/route.ts",
  "src/app/api/world/tick/route.ts",
  "src/app/api/world/visual/generate/route.ts",
  "src/app/api/world/visual/judge/route.ts",
])

const mutationRoutes = listFiles(routeRoot)
  .filter((file) => /export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\b/u.test(fs.readFileSync(file, "utf8")))
  .map((file) => path.relative(root, file).replaceAll("\\", "/"))
  .sort()

assert.deepEqual(
  mutationRoutes,
  [playerSessionRoute, ...expectedAuthorizedRoutes.keys(), ...localOperatorRoutes, ...allowedReadOnlyMutationHandlers].sort(),
  "Every mutation-shaped API handler must be explicitly classified",
)

for (const [route, action] of expectedAuthorizedRoutes) {
  const source = fs.readFileSync(path.join(root, route), "utf8")
  assert.match(source, /claimOwnerWriteAuthorization\s*\(/u, `${route} must claim Owner authorization`)
  assert.ok(source.includes(action), `${route} must bind action ${action}`)
  assert.match(source, /target:\s*\{/u, `${route} must bind a concrete target`)
  assert.match(source, /payload:\s*/u, `${route} must bind the write payload`)
}

for (const route of localOperatorRoutes) {
  const source = fs.readFileSync(path.join(root, route), "utf8")
  assert.match(source, /verifyLocalOperatorMutation\s*\(/u, `${route} must verify the local operator session`)
  assert.doesNotMatch(source, /claimOwnerWriteAuthorization\s*\(/u, `${route} must not require a per-request Owner authorization`)
}

const readOnlyZiwei = fs.readFileSync(path.join(root, "src/app/api/ziwei/full-chart/route.ts"), "utf8")
assert.doesNotMatch(readOnlyZiwei, /\b(writeFile|appendFile|mkdir|rename|rm|unlink)\b/u)

const sessionRoute = fs.readFileSync(path.join(root, playerSessionRoute), "utf8")
assert.match(sessionRoute, /return playerSessionHandlers\.POST\(request\)/u)
const sessionService = fs.readFileSync(path.join(root, "src/server/world-player-access/session.mjs"), "utf8")
assert.match(sessionService, /requestOrigin\(request,\s*true\)/u)

runCryptographicAuthorizationChecks()
console.log(`Project owner write authorization checks passed: ${mutationRoutes.length} mutation-shaped APIs classified, signatures, payload bindings and one-time consumption verified.`)

function runCryptographicAuthorizationChecks() {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ai-pet-owner-auth-check-"))
  try {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519")
    const registryPath = path.join(testRoot, "trust-registry.json")
    const registry = {
      schemaVersion: "project-owner-trust-registry-v1",
      status: "active",
      keys: [{
        keyId: "test-owner-key",
        status: "active",
        algorithm: "ed25519",
        publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
        allowedActions: ["world.create"],
        allowedScopes: ["world:test-world"],
      }],
    }
    fs.writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`, "utf8")
    const registrySha256 = sha256(fs.readFileSync(registryPath))
    const expectation = {
      action: "world.create",
      method: "POST",
      route: "/api/world/create",
      target: { worldId: "test-world" },
      payload: { ownerId: "owner-1", worldId: "test-world" },
    }
    const authorizationPath = writeAuthorization({ testRoot, privateKey, expectation, authorizationId: "valid-once" })
    const providedSha256 = sha256(fs.readFileSync(path.join(testRoot, authorizationPath)))
    const verified = verifyOwnerAuthorization({
      root: testRoot,
      authorizationPath,
      providedSha256,
      ownerCommandRef: "test-owner-command",
      scope: "world:test-world",
      expectation,
      trustRegistryPath: registryPath,
      trustRegistrySha256: registrySha256,
      now: new Date("2026-08-03T00:00:00.000Z"),
    })
    const consumptionPath = consumeOwnerAuthorization(verified, { root: testRoot })
    assert.ok(fs.existsSync(path.join(testRoot, consumptionPath)))
    assertCoreError(() => consumeOwnerAuthorization(verified, { root: testRoot }), "owner_authorization_already_consumed")

    const mismatchPath = writeAuthorization({ testRoot, privateKey, expectation, authorizationId: "binding-check" })
    const mismatchSha = sha256(fs.readFileSync(path.join(testRoot, mismatchPath)))
    assertCoreError(() => verifyOwnerAuthorization({
      root: testRoot,
      authorizationPath: mismatchPath,
      providedSha256: mismatchSha,
      ownerCommandRef: "test-owner-command",
      scope: "world:test-world",
      expectation: { ...expectation, target: { worldId: "different-world" } },
      trustRegistryPath: registryPath,
      trustRegistrySha256: registrySha256,
      now: new Date("2026-08-03T00:00:00.000Z"),
    }), "owner_authorization_binding_mismatch")
    assertCoreError(() => verifyOwnerAuthorization({
      root: testRoot,
      authorizationPath: mismatchPath,
      providedSha256: mismatchSha,
      ownerCommandRef: "test-owner-command",
      scope: "world:test-world",
      expectation: { ...expectation, payload: { ownerId: "attacker", worldId: "test-world" } },
      trustRegistryPath: registryPath,
      trustRegistrySha256: registrySha256,
      now: new Date("2026-08-03T00:00:00.000Z"),
    }), "owner_authorization_binding_mismatch")
    assertCoreError(() => verifyOwnerAuthorization({
      root: testRoot,
      authorizationPath: mismatchPath,
      providedSha256: mismatchSha,
      ownerCommandRef: "test-owner-command",
      scope: "world:test-world",
      expectation,
      trustRegistryPath: registryPath,
      trustRegistrySha256: "0".repeat(64),
      now: new Date("2026-08-03T00:00:00.000Z"),
    }), "owner_trust_registry_hash_mismatch")

    const forged = JSON.parse(fs.readFileSync(path.join(testRoot, mismatchPath), "utf8"))
    forged.signature.valueBase64 = Buffer.alloc(64, 7).toString("base64")
    fs.writeFileSync(path.join(testRoot, mismatchPath), `${JSON.stringify(forged, null, 2)}\n`, "utf8")
    assertCoreError(() => verifyOwnerAuthorization({
      root: testRoot,
      authorizationPath: mismatchPath,
      providedSha256: sha256(fs.readFileSync(path.join(testRoot, mismatchPath))),
      ownerCommandRef: "test-owner-command",
      scope: "world:test-world",
      expectation,
      trustRegistryPath: registryPath,
      trustRegistrySha256: registrySha256,
      now: new Date("2026-08-03T00:00:00.000Z"),
    }), "owner_signature_invalid")
    assertCoreError(() => verifyOwnerAuthorization({
      root: testRoot,
      authorizationPath: "../request.json",
      providedSha256: "0".repeat(64),
      ownerCommandRef: "test-owner-command",
      scope: "world:test-world",
      expectation,
      trustRegistryPath: registryPath,
      trustRegistrySha256: registrySha256,
    }), "owner_authorization_path_invalid")
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true })
  }
}

function writeAuthorization({ testRoot, privateKey, expectation, authorizationId }) {
  const unsigned = {
    schemaVersion: "project-owner-write-authorization-v2",
    authorizationId,
    status: "authorized",
    validFromUtc: "2026-08-02T00:00:00.000Z",
    expiresAtUtc: "2026-08-04T00:00:00.000Z",
    ownerDecision: { decision: "authorized", commandRef: "test-owner-command", scope: "world:test-world" },
    authorizedActions: [expectation.action],
    binding: authorizationBinding(expectation),
  }
  const authorization = {
    ...unsigned,
    signature: {
      algorithm: "ed25519",
      keyId: "test-owner-key",
      valueBase64: sign(null, Buffer.from(canonicalJson(unsigned), "utf8"), privateKey).toString("base64"),
    },
  }
  const relativePath = `.runtime/ai-painter/owner-action-requests/${authorizationId}/request.json`
  const absolutePath = path.join(testRoot, relativePath)
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true })
  fs.writeFileSync(absolutePath, `${JSON.stringify(authorization, null, 2)}\n`, "utf8")
  return relativePath
}

function assertCoreError(callback, expectedCode) {
  assert.throws(callback, (error) => error instanceof OwnerAuthorizationCoreError && error.code === expectedCode)
}

function listFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name)
    return entry.isDirectory() ? listFiles(absolute) : [absolute]
  })
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex")
}
