import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { writeExclusiveEvidence } from './exclusive-evidence-write.mjs'

function registryFixturePaths(root) {
  const runtime = root + '/.runtime';
  const painter = runtime + '/ai-painter';
  const registry = painter + '/current-execution-registry';
  const database = registry + '/registry.sqlite';
  return [[root, true], [runtime, true], [painter, true], [registry, true],
    [database, false], [database + '-wal', false], [database + '-shm', false]];
}

// Both CPU entry suites use this request/acknowledgement protocol. Only a
// standalone suite opens local connections; a managed suite awaits its owner.
export function createCpuRegistryFixtureClient({
  inside, fixtureOutputRoot, checkFixtureBudget, fileBinding, readBound, digest,
  validateCpuRegistryFixtureLeaseRequest, cpuRegistryContext, isManaged, projectRoot = process.cwd(),
}) {
  const connections = new Map();
  const physical = logical => inside(projectRoot, logical);
  const identity = stat => `${stat.dev}:${stat.ino}`;

  function isolatedRegistryRoot(name) {
    assert.ok(['dispatch', 'finalization', 'failure'].includes(name));
    const logical = cpuRegistryContext().entryRoot + '/r/' + name;
    const target = physical(logical);
    assert.equal(fs.existsSync(target), false, 'old registry fixture refused');
    fs.mkdirSync(target, {recursive: true});
    return path.resolve(projectRoot, logical);
  }

  function cpuKeeperWrite(logical, value) {
    assert.ok(logical.startsWith(fixtureOutputRoot() + '/'), 'keeper output outside CPU budget root');
    const bytes = Buffer.from(JSON.stringify(value) + '\n');
    assert.ok(bytes.length <= 8192, 'bounded keeper message');
    checkFixtureBudget(bytes.length);
    const target = physical(logical);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    writeExclusiveEvidence(target, bytes);
    return {path: logical, sha256: digest(bytes)};
  }

  function serveComponentKeeper(root, context, request, requestBinding, readyStat) {
    const {name, root: logical} = request;
    assert.equal(connections.has(name), false);
    assert.deepEqual(fs.readdirSync(root), [], 'fresh component keeper fixture required');
    const database = logical + '/.runtime/ai-painter/current-execution-registry/registry.sqlite';
    const databasePath = path.resolve(root, '.runtime/ai-painter/current-execution-registry/registry.sqlite');
    if (process.platform === 'win32') assert.ok(databasePath.length + 12 < 260, 'SQLite sidecar path ceiling');
    fs.mkdirSync(path.dirname(databasePath), {recursive: true});
    const connection = new DatabaseSync(databasePath);
    const slot = {connection, root, logical, database, closed: false};
    connections.set(name, slot);
    connection.exec('PRAGMA journal_mode = WAL; PRAGMA user_version = 0;');
    assert.equal(connection.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
    assert.equal(connection.prepare('SELECT COUNT(*) AS count FROM sqlite_schema').get().count, 0);
    assert.equal(connection.isTransaction, false);
    const identities = registryFixturePaths(logical).map(([file, directory]) => {
      const stat = fs.lstatSync(physical(file), {bigint: true});
      assert.ok(!stat.isSymbolicLink() && (directory ? stat.isDirectory() : stat.isFile()));
      return {path: file, directory, identity: identity(stat)};
    });
    assert.equal(identities[0].identity, request.rootIdentity);
    checkFixtureBudget();
    const ack = context.entryRoot + '/sqlite-keeper-ack-' + name;
    slot.acknowledgement = cpuKeeperWrite(ack + '.json', {
      schema: 'cpu-registry-fixture-keeper-ack-v1', ...context, name, root: logical, rootIdentity: request.rootIdentity,
      childRequest: requestBinding, readyIdentity: identity(readyStat), identities, walActivated: true,
      emptySchema: true, activeTransaction: false, keeperWritesWhileChildActive: 0, nativeAuthorityClaimed: false,
    });
    writeExclusiveEvidence(physical(ack + '.ready'), Buffer.alloc(0));
    slot.identities = identities;
  }

  async function acquireRegistryKeeper(root) {
    const context = cpuRegistryContext();
    const logical = path.relative(projectRoot, root).split(path.sep).join('/');
    const name = path.basename(root);
    const stat = fs.lstatSync(root, {bigint: true});
    assert.ok(stat.isDirectory() && !stat.isSymbolicLink());
    const request = {schema: 'cpu-registry-fixture-keeper-request-v1', ...context, name, root: logical, rootIdentity: identity(stat)};
    delete request.entryRoot;
    validateCpuRegistryFixtureLeaseRequest(context, request);
    const prefix = context.entryRoot + '/sqlite-keeper-';
    const requestBinding = cpuKeeperWrite(prefix + 'request-' + name + '.json', request);
    const ready = physical(prefix + 'request-' + name + '.ready');
    writeExclusiveEvidence(ready, Buffer.alloc(0));
    const readyStat = fs.lstatSync(ready, {bigint: true});
    if (!isManaged()) {
      serveComponentKeeper(root, context, request, requestBinding, readyStat);
    }
    const ackPath = prefix + 'ack-' + name;
    const ackReady = physical(ackPath + '.ready');
    const deadline = Date.now() + 5000;
    while (!fs.existsSync(ackReady)) {
      assert.ok(Date.now() < deadline, 'same-call SQLite keeper acknowledgement deadline');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const notify = fs.lstatSync(ackReady, {bigint: true});
    assert.ok(notify.isFile() && !notify.isSymbolicLink() && notify.size === 0n);
    const acknowledgement = fileBinding(projectRoot, ackPath + '.json');
    const ack = JSON.parse(readBound(projectRoot, acknowledgement));
    assert.equal(ack.schema, 'cpu-registry-fixture-keeper-ack-v1');
    for (const key of ['callIdentity', 'entryRoot', 'request', 'declaration']) assert.deepEqual(ack[key], context[key]);
    assert.deepEqual(ack.childRequest, requestBinding);
    assert.equal(ack.name, name);
    assert.equal(ack.root, logical);
    assert.equal(ack.rootIdentity, request.rootIdentity);
    assert.equal(ack.readyIdentity, identity(readyStat));
    assert.equal(ack.walActivated, true);
    assert.equal(ack.emptySchema, true);
    assert.equal(ack.activeTransaction, false);
    assert.equal(ack.keeperWritesWhileChildActive, 0);
    assert.equal(ack.nativeAuthorityClaimed, false);
    const expected = registryFixturePaths(logical);
    assert.equal(ack.identities.length, expected.length);
    for (const [index, [file, directory]] of expected.entries()) {
      const current = fs.lstatSync(physical(file), {bigint: true});
      const actual = ack.identities[index];
      assert.equal(actual.path, file);
      assert.equal(actual.directory, directory);
      assert.ok(!current.isSymbolicLink() && (directory ? current.isDirectory() : current.isFile()));
      assert.equal(actual.identity, identity(current));
    }
    cpuKeeperWrite(prefix + 'consumed-' + name + '.json', {
      schema: 'cpu-registry-fixture-keeper-consumed-v1', ...context, name, root: logical, rootIdentity: request.rootIdentity,
      childRequest: requestBinding, acknowledgement, identities: ack.identities, nativeAuthorityClaimed: false,
    });
  }

  function closeComponentKeepers() {
    if (connections.size === 0) return;
    const observations = [];
    const errors = [];
    for (const [name, slot] of connections) {
      let sidecars = [];
      try {
        assert.ok(slot.identities, 'CPU registry fixture activation incomplete: ' + name);
        sidecars = slot.identities.filter(item => /registry\.sqlite-(wal|shm)$/u.test(item.path))
          .map(item => ({path: item.path, beforeBytes: fs.statSync(physical(item.path)).size}));
      } catch (error) {
        errors.push(error);
      }
      try {
        slot.connection.close();
        slot.closed = true;
        for (const item of sidecars) {
          const target = physical(item.path);
          item.afterBytes = fs.existsSync(target) ? fs.statSync(target).size : 0;
        }
        observations.push({name, closed: true, sidecars});
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, 'CPU registry fixture cleanup failed', {cause: errors[0]});
    const outputRoot = fixtureOutputRoot();
    cpuKeeperWrite(outputRoot + '/component-keeper-lifecycle.json', {
      schema: 'object-support-structure-quality-isolated-sqlite-keeper-lifecycle-v1', outputRoot,
      nativeAuthorityClaimed: false, processCleanupQualificationGranted: false, observations,
    });
    checkFixtureBudget();
    process.stdout.write('# retained CPU fixture evidence: ' + outputRoot + '\n');
  }

  return {cpuKeeperWrite, isolatedRegistryRoot, acquireRegistryKeeper, closeComponentKeepers};
}

// Exercise real registry transactions in the caller's private CPU fixture.
export function createCpuRegistryFixtureActions({
  registry, capabilityVersion, acquireRegistryKeeper, fixtureOutputRoot, checkFixtureBudget, inside, digest, isManaged,
}) {
  const actionSequences = new Map();

  function fixtureWrite(root, logical, value) {
    const allowed = fs.realpathSync(inside(process.cwd(), fixtureOutputRoot()));
    const scope = path.relative(allowed, fs.realpathSync(root));
    assert.ok(scope && !scope.startsWith('..') && !path.isAbsolute(scope), 'private registry root outside CPU budget');
    const target = path.resolve(root, logical);
    const relative = path.relative(root, target);
    assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative));
    fs.mkdirSync(path.dirname(target), {recursive: true});
    const bytes = Buffer.from(JSON.stringify(value) + '\n');
    checkFixtureBudget(bytes.length);
    if (fs.existsSync(target)) {
      assert.deepEqual(fs.readFileSync(target), bytes, 'fixture evidence cannot be overwritten');
    } else {
      fs.writeFileSync(target, bytes, {flag: 'wx'});
    }
    return {path: logical, sha256: digest(bytes)};
  }

  async function initializeIsolatedRegistry(root) {
    await acquireRegistryKeeper(root);
    const candidate = fixtureWrite(root, 'fixture/candidate.json', {
      schemaVersion: 'stage4-post-decode-bounded-candidate-v1', status: 'cpu_inactive_candidate_planned_not_implemented',
    });
    const terminal = fixtureWrite(root, 'fixture/planning-terminal.json', {
      schemaVersion: 'stage4-post-decode-failure-bounded-planning-terminal-v1', executionState: 'completed',
      status: 'bounded_candidate_planning_completed', planningRunId: 'isolated-cpu-plan', nextAction: 'cpu-fixture-only', candidate,
    });
    const capsule = fixtureWrite(root, 'fixture/planning-capsule.json', {
      schemaVersion: 'ai-painter-local-task-capsule-v2', latestTerminal: terminal,
    });
    const latest = fixtureWrite(root, 'fixture/formal/phase-terminal.json', {
      schemaVersion: 'stage4-post-decode-object-rgb-stage0-terminal-v1', executionState: 'completed',
      status: 'post_decode_object_rgb_stage0_real_visual_failure', runId: 'isolated-historical-fixture',
    });
    for (const file of ['execution-state.json', 'machine-review.json', 'training-output/progress.json']) {
      fixtureWrite(root, 'fixture/formal/' + file, {status: 'fixture_only'});
    }
    const initial = await registry.initializeCurrentExecutionRegistry({
      projectRoot: root, currentTaskCapsulePath: capsule.path, currentTaskTerminalPath: terminal.path,
      currentCandidatePath: candidate.path, latestTrainingTerminalPath: latest.path, archivedEvidenceNamespaces: [],
    });
    assert.equal(initial.ok, true);
    checkFixtureBudget();
    return initial;
  }

  function registryOptions(root, fixture, initial, evidence, {state = 'completed', activeExecution = null} = {}) {
    const sequence = (actionSequences.get(root) ?? 0) + 1;
    actionSequences.set(root, sequence);
    const {runId, packageId} = fixture.plan;
    const executionPackage = fixtureWrite(root, fixture.packageBinding.path, {fixtureKind: 'isolated-package-not-production', runId});
    const terminal = fixtureWrite(root, 'fixture/action-terminal-' + sequence + '.json', {...evidence, executionPackage});
    const capsule = fixtureWrite(root, 'fixture/action-capsule-' + sequence + '.json', {
      schemaVersion: 'ai-painter-local-task-capsule-v1', integrity: {status: 'verified'},
      evidence: [
        {...terminal, kind: 'actual_action_terminal', sha256Verified: true},
        {...executionPackage, kind: 'isolated_execution_package', sha256Verified: true},
      ],
    });
    return {
      projectRoot: root, capabilityVersion, packageId, runId, taskId: runId,
      taskKind: 'object_support_structure_quality_cpu_fixture', taskGoal: 'CPU-only isolated registry contract verification; no production execution.',
      lifecycleStage: 'dry_single_world_256x192', executionState: state, activity: 'diagnostic_fixture_terminal',
      queueStatus: state === 'executing' ? 'running' : state === 'package_materialized' ? 'ready' : state,
      nextMachineAction: state === 'package_materialized' ? runId : null,
      taskCapsulePath: capsule.path, terminalEvidencePath: terminal.path, activeExecution,
      expectedPreviousRegistryRevision: initial.registry.registryRevision, expectedPreviousRegistrySha256: initial.registrySha256,
      _testHooks: {currentProcessIdentity: 'explicit-isolated-cpu-writer'},
    };
  }

  async function publishPrepared(options) {
    const prepared = await registry.prepareCurrentExecutionRegistryAdvance(options);
    assert.equal(prepared.status, 'prepared_not_published');
    const result = await registry.finalizePreparedCurrentExecutionRegistryAdvance({
      projectRoot: options.projectRoot, transactionId: prepared.transactionId, _testHooks: options._testHooks,
    });
    assert.equal(result.ok, true);
    checkFixtureBudget();
    return result;
  }

  function recordRegistryProof(root, proof, read) {
    const file = path.resolve(root, '.runtime/ai-painter/current-execution-registry/registry.sqlite');
    const database = new DatabaseSync(file, {readOnly: true});
    let revision, transaction;
    try {
      revision = database.prepare('SELECT * FROM registry_revisions WHERE registry_revision = ?').get(read.registry.registryRevision);
      assert.equal(revision.current_sha256, read.registrySha256);
      assert.equal(revision.transaction_id, read.registry.transactionId);
      transaction = database.prepare('SELECT * FROM registry_transactions WHERE transaction_id = ?').get(read.registry.transactionId);
      assert.equal(transaction.status, 'committed');
      assert.equal(transaction.current_sha256, read.registrySha256);
    } finally {
      database.close();
    }
    fixtureWrite(root, 'fixture-proof.json', {
      ...proof, fixtureKind: 'actual-isolated-registry-IO-and-SHA-not-production', projectRoot: root,
      publicRegistryCodeMocked: false, readerMocked: false, nativeCalls: 0, gpuCalls: 0, productionRegistryWrites: 0,
      writerIdentityTestHookUsed: true, realActiveProcessLivenessVerified: false,
      sqliteRevision: {...revision}, sqliteTransaction: {...transaction}, externalManagedKeeper: isManaged(),
    });
  }

  async function assertIncompleteStatesRejected(root, fixture, initial, terminal, states, original, transition) {
    for (const state of states) {
      const incomplete = {...terminal};
      if (state === undefined) delete incomplete.executionState;
      else incomplete.executionState = state;
      const options = registryOptions(root, fixture, initial, incomplete, transition);
      await assert.rejects(registry.prepareCurrentExecutionRegistryAdvance(options), /advanced_terminal_not_completed/u);
      assert.deepEqual(fs.readFileSync(path.resolve(root, registry.CURRENT_EXECUTION_REGISTRY_PATH)), original);
    }
  }

  async function assertDispatchTransition(root, fixture) {
    const initial = await initializeIsolatedRegistry(root);
    const terminal = {
      schema: 'object-support-structure-quality-dispatch-completed-v1',
      status: 'diagnostic_dispatched', executionState: 'completed', capabilityVersion,
      runId: fixture.plan.runId, packageId: fixture.plan.packageId, trainingStarted: false, gpuStarted: false,
    };
    const currentPath = path.resolve(root, registry.CURRENT_EXECUTION_REGISTRY_PATH);
    const original = fs.readFileSync(currentPath);
    const transition = {state: 'package_materialized'};
    const incompleteStates = [undefined, 'qualification_pending', 'executing'];
    await assertIncompleteStatesRejected(root, fixture, initial, terminal, incompleteStates, original, transition);
    const missingActive = registryOptions(root, fixture, initial, terminal, {state: 'executing'});
    await assert.rejects(registry.prepareCurrentExecutionRegistryAdvance(missingActive), /registry_active_execution_missing/u);
    assert.deepEqual(fs.readFileSync(currentPath), original);

    const accepted = await publishPrepared(registryOptions(root, fixture, initial, terminal, transition));
    const read = await registry.readCurrentExecutionRegistry(root);
    assert.equal(read.ok, true);
    assert.equal(read.registry.activeExecution, null);
    assert.equal(read.registry.executionState, 'package_materialized');
    assert.equal(read.currentTaskTerminal.executionState, 'completed');
    assert.equal(read.currentTaskTerminal.trainingStarted, false);
    assert.equal(read.currentTaskTerminal.gpuStarted, false);
    recordRegistryProof(root, {
      rejections: incompleteStates.map(state => state ?? 'missing'), executingWithoutActiveIdentityRejected: true,
      acceptedRevision: accepted.registry.registryRevision, readerVerified: read.ok, terminal: read.currentTaskTerminal,
    }, read);
  }

  async function assertFinalizationTransition(root, fixture) {
    const initial = await initializeIsolatedRegistry(root);
    const terminal = {
      schema: 'object-support-structure-quality-review-terminal-v1',
      status: 'dry_single_world_review_passed', executionState: 'completed', capabilityVersion,
      runId: fixture.plan.runId, packageId: fixture.plan.packageId,
      formalStage4QualificationGranted: false, runtimePublicationGranted: false,
    };
    const currentPath = path.resolve(root, registry.CURRENT_EXECUTION_REGISTRY_PATH);
    const original = fs.readFileSync(currentPath);
    await assertIncompleteStatesRejected(root, fixture, initial, terminal, [undefined, 'executing'], original);
    const changed = registryOptions(root, fixture, initial, terminal);
    fs.appendFileSync(path.resolve(root, changed.terminalEvidencePath), ' ');
    await assert.rejects(registry.prepareCurrentExecutionRegistryAdvance(changed), /current_task_evidence_actual_action_terminal_hash_mismatch/u);
    assert.deepEqual(fs.readFileSync(currentPath), original);

    const accepted = await publishPrepared(registryOptions(root, fixture, initial, terminal));
    const read = await registry.readCurrentExecutionRegistry(root);
    assert.equal(read.ok, true);
    assert.equal(read.registry.activeExecution, null);
    assert.equal(read.currentTaskTerminal.executionState, 'completed');
    assert.equal(read.currentTaskTerminal.formalStage4QualificationGranted, false);
    assert.equal(read.currentTaskTerminal.runtimePublicationGranted, false);
    recordRegistryProof(root, {
      tamperedActualBytesRejected: true, tamperedTerminalPath: changed.terminalEvidencePath,
      acceptedRevision: accepted.registry.registryRevision, readerVerified: read.ok, terminal: read.currentTaskTerminal,
    }, read);
  }

  return {
    fixtureWrite, initializeIsolatedRegistry, registryOptions, publishPrepared, recordRegistryProof,
    assertDispatchTransition, assertFinalizationTransition,
  };
}

// Each version retains its own admission checks and failed live connections.
// This shared lifecycle grants no native execution or source qualification.
export function createCpuRegistryFixtureKeeper({validateRequest, inside, nodeIdentity, json, read, bind, registryFixtureNames, validateCpuRegistryFixtureLeaseRequest, cpuRegistryFixtureBudgetTotal, assertCpuNegativeInputBudget, OUTER_TERMINAL_BYTES}) {
  const retainedRegistryKeepers=new Set()
  return class CpuRegistryFixtureKeeper {
  #root;#context;#persist;#measure;#ceased;#monitorEnded;#slots=new Map();#receipt;#source;#currentPrograms
  constructor({root,entryRoot,requestBinding,declarationBinding,callIdentity,persist,measure,ceased,monitorEnded}){
    const {request, currentPrograms}=validateRequest({root,entryRoot,requestBinding,declarationBinding,callIdentity,persist,measure,ceased,monitorEnded})
    this.#root=root;this.#source=request.programBindings;this.#currentPrograms=currentPrograms
    this.#context={callIdentity,request:requestBinding,declaration:declarationBinding,entryRoot}
    this.#persist=persist;this.#measure=measure;this.#ceased=ceased;this.#monitorEnded=monitorEnded
    const entry=fs.lstatSync(inside(root,entryRoot),{bigint:true})
    assert.ok(entry.isDirectory()&&!entry.isSymbolicLink(),"ordinary current CPU entry")
    this.#receipt={schema:"cpu-registry-fixture-keeper-lifecycle-v1",...this.#context,entryIdentity:nodeIdentity(entry),
      opened:[],scans:0,peakCountedBytes:0,peakObservedDiskBytes:0,lastLiveScanBytes:null,preCloseBytes:null,postCloseBytes:null,
      closedSidecarDebitBytes:0,closedSidecarMeasurements:[],lastAccounting:null,preCloseAccounting:null,postCloseAccounting:null,
      closeErrors:[],evidenceErrors:[],consumptionErrors:[],childConsumptions:[],releaseConfirmed:false,processCeased:false,activeMonitoringEnded:false,nativeAuthorityClaimed:false}
  }
  context(){return structuredClone(this.#context)}
  closedSidecarDebitBytes(){return this.#receipt.closedSidecarDebitBytes}
  receipt(){return {...structuredClone(this.#receipt),handleStates:[...this.#slots.values()].map(s=>({name:s.name,
    activationComplete:s.activationComplete,closed:s.closed===true,activationError:s.activationError??null}))}}
  recordEvidenceError(stage,error){this.#receipt.evidenceErrors.push({stage,error:String(error).slice(0,2048)});retainedRegistryKeepers.add(this)}
  #origin(){
    read(this.#root,this.#context.request);read(this.#root,this.#context.declaration)
    const entry=fs.lstatSync(inside(this.#root,this.#context.entryRoot),{bigint:true})
    assert.ok(entry.isDirectory()&&!entry.isSymbolicLink()&&nodeIdentity(entry)===this.#receipt.entryIdentity,"CPU registry entry replaced")
  }
  #check(slot){
    for(const item of [...slot.identities,...slot.notifications]){
      const s=fs.lstatSync(inside(this.#root,item.path),{bigint:true})
      assert.ok(!s.isSymbolicLink()&&(item.directory?s.isDirectory():s.isFile())&&nodeIdentity(s)===item.identity,"CPU registry keeper file/root identity changed: "+item.path)
    }
    assert.equal(slot.database.isTransaction,false,"CPU registry keeper must not hold a read/write transaction")
    for(const binding of slot.protocolBindings)read(this.#root,binding)
  }
  service(){
    assert.equal(this.#receipt.releaseConfirmed,false,"released CPU registry keeper cannot be reused")
    this.#origin()
    const allowedNotifications=new Set(registryFixtureNames.flatMap(name=>["request-"+name+".json","request-"+name+".ready",
      "ack-"+name+".json","ack-"+name+".ready","consumed-"+name+".json"]).map(n=>"sqlite-keeper-"+n))
    for(const entry of fs.readdirSync(inside(this.#root,this.#context.entryRoot)))
      if(entry.startsWith("sqlite-keeper-"))assert.ok(allowedNotifications.has(entry),"unknown CPU registry keeper notification")
    for(const name of registryFixtureNames){
      if(this.#slots.has(name)){this.#check(this.#slots.get(name));continue}
      const ready=this.#context.entryRoot+"/sqlite-keeper-request-"+name+".ready",readyPath=inside(this.#root,ready)
      if(!fs.existsSync(readyPath))continue // A not-yet-created fixed notification, never a vanished output.
      const readyStat=fs.lstatSync(readyPath,{bigint:true});assert.ok(readyStat.isFile()&&!readyStat.isSymbolicLink()&&readyStat.size===0n,"ordinary keeper ready notification")
      const logical=this.#context.entryRoot+"/sqlite-keeper-request-"+name+".json",binding=bind(this.#root,logical)
      assert.ok(fs.lstatSync(inside(this.#root,logical)).size<=4096,"bounded keeper request")
      const value=validateCpuRegistryFixtureLeaseRequest(this.#context,json(this.#root,binding))
      assert.equal(value.name,name)
      const fixture=inside(this.#root,value.root),before=fs.lstatSync(fixture,{bigint:true})
      assert.ok(before.isDirectory()&&!before.isSymbolicLink()&&nodeIdentity(before)===value.rootIdentity,"fresh ordinary keeper fixture root")
      assert.deepEqual(fs.readdirSync(fixture),[],"keeper fixture root must still be empty")
      assert.deepEqual(this.#currentPrograms(this.#root),this.#source,"source changed before keeper activation")
      const registry=value.root+"/.runtime/ai-painter/current-execution-registry",physical=inside(this.#root,registry)
      fs.mkdirSync(physical,{recursive:true});const databasePath=registry+"/registry.sqlite"
      assert.equal(fs.existsSync(inside(this.#root,databasePath)),false,"old SQLite fixture refused")
      const database=new DatabaseSync(inside(this.#root,databasePath))
      const slot={database,identities:[],notifications:[{path:ready,directory:false,identity:nodeIdentity(readyStat)}],
        protocolBindings:[binding],name,request:binding,activationComplete:false}
      this.#slots.set(name,slot);retainedRegistryKeepers.add(this)
      for(const [p,directory]of [[value.root,true],[value.root+"/.runtime",true],[value.root+"/.runtime/ai-painter",true],[registry,true],[databasePath,false]]){
        const s=fs.lstatSync(inside(this.#root,p),{bigint:true});assert.ok(!s.isSymbolicLink()&&(directory?s.isDirectory():s.isFile()),"ordinary keeper activation root/database")
        slot.identities.push({path:p,directory,identity:nodeIdentity(s)})
      }
      // Establish a real WAL connection before acknowledging. No keeper SQL
      // runs after activation until the confirmed synchronous final close.
      try{database.exec("PRAGMA journal_mode = WAL; PRAGMA user_version = 0;")
      assert.equal(database.prepare("PRAGMA journal_mode").get().journal_mode,"wal")
      assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_schema").get().count,0,"empty real keeper schema required")
      assert.equal(database.isTransaction,false,"keeper activation left a transaction")
      for(const [p,directory]of [[databasePath+"-wal",false],[databasePath+"-shm",false]]){
        const s=fs.lstatSync(inside(this.#root,p),{bigint:true});assert.ok(!s.isSymbolicLink()&&(directory?s.isDirectory():s.isFile()),"ordinary SQLite keeper artifact")
        slot.identities.push({path:p,directory,identity:nodeIdentity(s)})
      }
      assert.equal(slot.identities[0].identity,value.rootIdentity);slot.activationComplete=true
      }catch(error){slot.activationError=String(error);throw error}
      const ackLogical=this.#context.entryRoot+"/sqlite-keeper-ack-"+name+".json"
      const ack={schema:"cpu-registry-fixture-keeper-ack-v1",...this.#context,name,root:value.root,rootIdentity:value.rootIdentity,
        childRequest:binding,readyIdentity:nodeIdentity(readyStat),identities:slot.identities,walActivated:true,emptySchema:true,
        activeTransaction:false,keeperWritesWhileChildActive:0,nativeAuthorityClaimed:false}
      this.#persist(ackLogical,ack)
      const notify=inside(this.#root,this.#context.entryRoot+"/sqlite-keeper-ack-"+name+".ready");writeExclusiveEvidence(notify,Buffer.alloc(0))
      const ackBinding=bind(this.#root,ackLogical);slot.protocolBindings.push(ackBinding)
      slot.notifications.push({path:this.#context.entryRoot+"/sqlite-keeper-ack-"+name+".ready",directory:false,
        identity:nodeIdentity(fs.lstatSync(notify,{bigint:true}))})
      slot.ack=ack;slot.ackBinding=ackBinding
      this.#receipt.opened.push({...ack,acknowledgement:ackBinding})
      this.#check(slot)
    }
  }
  recordScan(observation){
    const charges={...observation,closedSidecarDebitBytes:this.closedSidecarDebitBytes()}
    const bytes=cpuRegistryFixtureBudgetTotal(charges)
    assertCpuNegativeInputBudget(bytes,0,8*1024**2)
    this.#receipt.scans++;this.#receipt.lastLiveScanBytes=bytes;this.#receipt.peakCountedBytes=Math.max(this.#receipt.peakCountedBytes,bytes)
    this.#receipt.peakObservedDiskBytes=Math.max(this.#receipt.peakObservedDiskBytes,charges.diskBytes)
    this.#receipt.lastAccounting={...charges,accountedBytes:bytes,closedSidecarDebitIsCurrentDiskMeasurement:false}
    return this.#receipt.lastAccounting
  }
  release(){
    this.#receipt.processCeased=this.#ceased()===true;this.#receipt.activeMonitoringEnded=this.#monitorEnded()===true
    assert.ok(this.#receipt.processCeased&&this.#receipt.activeMonitoringEnded,"CPU keeper release requires retained ceased child and ended monitoring")
    assert.equal(this.#receipt.releaseConfirmed,false,"CPU keeper double release")
    this.#origin();assert.deepEqual(this.#currentPrograms(this.#root),this.#source,"CPU source changed at keeper release")
    for(const slot of this.#slots.values())this.#check(slot)
    this.#receipt.preCloseAccounting=this.recordScan(this.#measure());this.#receipt.preCloseBytes=this.#receipt.preCloseAccounting.accountedBytes
    const sidecars=[]
    for(const slot of this.#slots.values())for(const item of slot.identities.filter(x=>/registry\.sqlite-(wal|shm)$/u.test(x.path))){
      const s=fs.lstatSync(inside(this.#root,item.path),{bigint:true})
      assert.ok(s.isFile()&&!s.isSymbolicLink()&&nodeIdentity(s)===item.identity,"actual owned sidecar before close")
      sidecars.push({slot,path:item.path,identity:item.identity,beforeBytes:Number(s.size)})
    }
    // Hold every measured sidecar before closing. Only a successfully observed
    // same-inode post-close file may remove overlap with current physical disk.
    this.#receipt.closedSidecarDebitBytes+=sidecars.reduce((n,s)=>n+s.beforeBytes,0)
    for(const slot of this.#slots.values()){
      const logical=this.#context.entryRoot+"/sqlite-keeper-consumed-"+slot.name+".json"
      if(!fs.existsSync(inside(this.#root,logical)))continue // No child completion proof was published.
      try{const binding=bind(this.#root,logical),consumed=json(this.#root,binding)
        assert.equal(consumed.schema,"cpu-registry-fixture-keeper-consumed-v1")
        for(const key of ["callIdentity","entryRoot","request","declaration"])assert.deepEqual(consumed[key],this.#context[key])
        assert.equal(consumed.name,slot.name);assert.equal(consumed.root,slot.ack.root);assert.equal(consumed.rootIdentity,slot.ack.rootIdentity)
        assert.deepEqual(consumed.childRequest,slot.request);assert.deepEqual(consumed.acknowledgement,slot.ackBinding)
        assert.deepEqual(consumed.identities,slot.identities);assert.equal(consumed.nativeAuthorityClaimed,false)
        this.#receipt.childConsumptions.push({name:slot.name,binding,acknowledgement:slot.ackBinding,rootIdentity:consumed.rootIdentity})
      }catch(error){this.#receipt.consumptionErrors.push({name:slot.name,error:String(error)})}
    }
    for(const slot of this.#slots.values()){
      try{slot.database.close();slot.closed=true}catch(error){this.#receipt.closeErrors.push({name:slot.name,error:String(error)})}
    }
    for(const item of sidecars){
      try{
        let afterBytes,absent=false
        try{const s=fs.lstatSync(inside(this.#root,item.path),{bigint:true})
          assert.ok(s.isFile()&&!s.isSymbolicLink()&&nodeIdentity(s)===item.identity,"owned sidecar replaced at close")
          afterBytes=Number(s.size)
        }catch(error){if(error.code!=="ENOENT"||item.slot.closed!==true)throw error;afterBytes=0;absent=true}
        const overlap=Math.min(item.beforeBytes,afterBytes),retainedDebit=item.beforeBytes-overlap
        this.#receipt.closedSidecarDebitBytes-=overlap
        this.#receipt.closedSidecarMeasurements.push({name:item.slot.name,path:item.path,identity:item.identity,
          beforeBytes:item.beforeBytes,afterBytes,absentAfterVerifiedClose:absent,retainedDebitBytes:retainedDebit,
          retainedDebitIsCurrentDiskMeasurement:false})
      }catch(error){this.#receipt.closeErrors.push({stage:"owned_sidecar_after_close",path:item.path,error:String(error)})}
    }
    try{this.#receipt.postCloseAccounting=this.recordScan(this.#measure());this.#receipt.postCloseBytes=this.#receipt.postCloseAccounting.accountedBytes
      const current=this.#receipt.postCloseAccounting,reserveBytes=OUTER_TERMINAL_BYTES
      const physicalOnly=cpuRegistryFixtureBudgetTotal({...current,closedSidecarDebitBytes:0,reserveBytes})
      const proposedWriteBytes=8*1024**2-physicalOnly
      if(this.closedSidecarDebitBytes()>0&&proposedWriteBytes>=0){
        assert.throws(()=>assertCpuNegativeInputBudget(current.accountedBytes+reserveBytes,proposedWriteBytes,8*1024**2),/combined output/u)
        this.#receipt.actualCloseBudgetBoundary={physicalDiskBytes:current.diskBytes,closedSidecarDebitBytes:this.closedSidecarDebitBytes(),
          streamBytes:current.streamBytes,guardBytes:current.guardBytes,linkReserveBytes:current.linkReserveBytes,reserveBytes,
          proposedWriteBytes,physicalOnlyFits:true,retainedLedgerRejected:true,bytesActuallyWritten:0,
          basis:"current retained-call real sidecar close measurements; pre-write rejection only"}
      }
    }
    catch(error){this.#receipt.closeErrors.push({stage:"post_close_scan",error:String(error)})}
    this.#receipt.releaseConfirmed=this.#receipt.closeErrors.length===0&&[...this.#slots.values()].every(s=>s.closed===true)
    if(this.#receipt.releaseConfirmed)retainedRegistryKeepers.delete(this)
    assert.ok(this.#receipt.releaseConfirmed,"CPU SQLite keeper close/accounting failed")
    return this.receipt()
  }
}
}


export function createQualityKeeperRequestValidator({
  json, read, inside, executionRoute, cpuNegativeInputLayout, nodeIdentity, finalProgramBindings, sourceFileCountMaximum,
}) {
  return function validateCpuRegistryKeeperRequest({root,entryRoot,requestBinding,declarationBinding,callIdentity,persist,measure,ceased,monitorEnded}) {
    assert.equal(typeof persist,"function");assert.equal(typeof measure,"function")
    assert.equal(typeof ceased,"function");assert.equal(typeof monitorEnded,"function")
    const request=json(root,requestBinding),declaration=json(root,declarationBinding)
    assert.match(callIdentity,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u)
    assert.equal(declaration.callIdentity,callIdentity);assert.deepEqual(declaration.request,requestBinding)
    const route=executionRoute(request.configuration.capabilityVersion)
    assert.equal(request.outputRoot,entryRoot);assert.deepEqual(request.formalSpecification,route.SPECIFICATION)
    assert.equal(request.schema,"object-support-structure-quality-cpu-request-v1")
    assert.equal(entryRoot,route.OUTPUT_ROOT+"/"+request.runId+"/cpu-entry")
    assert.equal(requestBinding.path,entryRoot.replace(/\/cpu-entry$/u,"")+"/cpu-request.json")
    assert.equal(declaration.schema,"cpu-negative-input-declaration-v1")
    assert.equal(declaration.runId,request.runId);assert.equal(declaration.packageId,request.packageId)
    assert.equal(declarationBinding.path,entryRoot.replace(/\/cpu-entry$/u,"")+"/cpu-negative-inputs/input-declaration.json")
    const inputOwner=entryRoot.replace(/\/cpu-entry$/u,"")
    assert.deepEqual(declaration.layout,cpuNegativeInputLayout(inputOwner),"exact current CPU fixture layout")
    const runtime=path.join(root,".runtime"),physicalRuntime=fs.realpathSync.native(runtime)
    assert.deepEqual(declaration.formalMapping,{projectPhysical:fs.realpathSync.native(root),projectIdentity:nodeIdentity(fs.lstatSync(root,{bigint:true})),
      runtimeIdentity:nodeIdentity(fs.lstatSync(runtime,{bigint:true})),physicalRuntime,
      physicalRuntimeIdentity:nodeIdentity(fs.lstatSync(physicalRuntime,{bigint:true})),physicalInputRoot:inside(root,declaration.layout.root)},"actual CPU keeper formal mapping")
    assert.deepEqual(declaration.programBindings,request.programBindings)
    const currentPrograms=finalProgramBindings(root,{capabilityVersion:route.CAPABILITY})
    assert.deepEqual(request.programBindings,currentPrograms,"current CPU registry source closure")
    assert.equal(Object.keys(request.programBindings).length,Object.keys(currentPrograms).length)
    assert.equal(new Set(Object.values(request.programBindings).map(b=>b.path)).size,
      new Set(Object.values(currentPrograms).map(b=>b.path)).size)
    assert.ok(Object.keys(currentPrograms).length<=sourceFileCountMaximum(route.CAPABILITY),"CPU registry source role ceiling")
    const sourcePaths=new Set();let sourceBytes=0
    for(const binding of Object.values(request.programBindings)){
      const raw=read(root,binding)
      assert.ok(raw.length<=1048576,"CPU registry source file byte ceiling")
      if(!sourcePaths.has(binding.path)){sourcePaths.add(binding.path);sourceBytes+=raw.length}
      assert.ok(sourceBytes<=16*1024**2,"CPU registry unique source byte ceiling")
    }
    const capabilityVersion=route.CAPABILITY
    return {request, currentPrograms: root => finalProgramBindings(root, {capabilityVersion})}
  }
}

export function recordLateCpuCleanup({confirmed, registryKeeper, scope, persist, maximum, failedReceipt}) {
  if (confirmed) {
    try {
      const cleanup = registryKeeper.release()
      persist(scope + '/late-cpu-registry-cleanup.json', cleanup, maximum())
    } catch (error) {
      registryKeeper.recordEvidenceError('late_cleanup', error)
      try {
        persist(scope + '/late-cpu-registry-cleanup-error.json', {
          error: String(error).slice(0, 2048), lifecycle: registryKeeper.receipt(),
        }, maximum())
      } catch (secondary) {
        registryKeeper.recordEvidenceError('late_cleanup_error_persistence', secondary)
      }
    }
  } else {
    registryKeeper.recordEvidenceError('closed_owner_terminal_unknown_cleanup',
      'owner closed without a usable current empty-Job proof; handles and guard retained')
    try {
      persist(scope + '/cpu-registry-terminal-unknown.json', {
        ownerClosed: true, processTreeCleanupConfirmed: false, observerEnded: true,
        handlesRetained: true, qualificationGranted: false, lifecycle: registryKeeper.receipt(),
      }, maximum())
    } catch (error) {
      registryKeeper.recordEvidenceError('terminal_unknown_evidence', error)
    }
  }
  if (failedReceipt) failedReceipt.cpuRegistryFixtures = registryKeeper.receipt()
}
