// The build tree is asset-specific: the asset and backtest a reader chooses decide which element specs
// exist, every dependency is read from a declared artefact, and a state this page does not understand can
// never become a green element.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const script=fs.readFileSync(path.join(root,'backtester/assets/backtest-engine-v2.js'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'backtester/assets/backtest-engine-v2.manifest.json'),'utf8'));
const example=JSON.parse(fs.readFileSync(path.join(root,'backtester/tests/fixtures/gatherer-status-example.json'),'utf8'));
const cases=JSON.parse(fs.readFileSync(path.join(root,'backtester/tests/fixtures/gatherer-status-v2-cases.json'),'utf8')).cases;
const clone=value=>JSON.parse(JSON.stringify(value));
const PROBE='{VIEW,CONNECTIONS,FLOW,viewState,stepState,readiness,elementReport,summaryRows,elementSentence,assets,currentAsset,currentBacktest,elementSpec,buildMap,buildLabel,buildStates,gathererReport,worstDependency,phrase}';

// The reader is evaluated without a DOM and without booting, so the derivation can be tested against the
// committed artefacts exactly as it runs in the browser.
function harness(sources=true){
  const context={document:{readyState:'loading',addEventListener(){}},console};
  vm.createContext(context);
  vm.runInContext(script.replace('  // --- Boot',`  globalThis.probe=${PROBE};\n  // --- Boot`),context);
  const p=context.probe;
  p.FLOW.manifest=JSON.parse(JSON.stringify(manifest));
  p.FLOW.asset='USD';
  p.FLOW.backtest='usd-25-factor-research';
  if(sources){
    for(const [key,value] of Object.entries(manifest.sources)){
      p.FLOW.sources[key]=JSON.parse(fs.readFileSync(path.join(root,value.url),'utf8').replace(/^\uFEFF/,''));
    }
  }
  return p;
}

test('every asset is offered and exactly one carries a research backtest',()=>{
  const p=harness();
  assert.deepEqual(p.assets().map(asset=>asset.id),['USD','EUR','GOLD','SILVER','NQ','BTC','WTI','GBP']);
  const registered=p.assets().filter(asset=>(asset.backtests||[]).length);
  assert.equal(registered.length,1);
  assert.equal(registered[0].id,'USD');
  assert.equal(registered[0].backtests.length,1);
  assert.equal(registered[0].backtests[0].id,'usd-25-factor-research');
  assert.equal(registered[0].backtests[0].kind,'research');
  assert.match(registered[0].backtests[0].label,/25-factor/i);
  for(const asset of p.assets().filter(asset=>asset.id!=='USD')) assert.deepEqual(asset.backtests,[]);
});

test('no fixture or implementation contract is offered as a second research backtest',()=>{
  const offers=harness().assets().flatMap(asset=>asset.backtests||[]);
  assert.equal(offers.length,1);
  for(const offer of offers) assert.doesNotMatch(offer.label,/fixture|constant|baseline|adapter|contract/i);
  assert.match(manifest.build.assets[0].backtests[0].not_offered,/none is offered as one/i);
});

test('the tree publishes exactly the three approved states',()=>{
  const p=harness();
  assert.deepEqual(p.buildStates().map(state=>state.key),['missing','in_progress','available']);
  assert.deepEqual(p.buildStates().map(state=>state.label),['Element missing','In progress','Available']);
  for(const [state,status] of Object.entries(manifest.build.map)){
    assert.ok(['missing','in_progress','available'].includes(status),`${state} maps to an unknown build state`);
  }
  assert.equal(p.buildMap('complete'),'available');
  assert.equal(p.buildMap('pending'),'in_progress');
  assert.equal(p.buildMap('blocked'),'missing');
  assert.equal(p.buildMap('unknown'),'missing');
  assert.equal(p.buildMap('not-a-state-this-page-knows'),'missing');
});

test('an element is never greener than its worst dependency',()=>{
  const p=harness(),rank=['missing','in_progress','available'];
  for(const view of p.VIEW){
    const report=p.elementReport(view.id);
    assert.ok(report.deps.length>0,`${view.id} declares no dependencies`);
    const worst=report.deps.map(dep=>dep.status).sort((a,b)=>rank.indexOf(a)-rank.indexOf(b))[0];
    assert.equal(report.status,worst,view.id);
  }
});

test('every dependency reads a declared artefact, and the gatherer is the split exception',()=>{
  const deps=Object.values(manifest.build.assets[0].backtests[0].elements).flatMap(element=>element.dependencies);
  assert.ok(deps.length>=30);
  for(const dep of deps){
    if(dep.gatherer){
      // The gatherer is read from its own published status file, so it declares no source of this page.
      assert.ok(['deployment','dataset'].includes(dep.gatherer),`${dep.id} declares an unknown gatherer kind`);
      assert.equal(dep.source,undefined,dep.id);
      assert.ok(dep.label,dep.id);
      continue;
    }
    assert.ok(dep.source in manifest.sources,`${dep.id} reads an undeclared source ${dep.source}`);
    assert.ok(Array.isArray(dep.rules)&&dep.rules.length,`${dep.id} declares no rule`);
    assert.ok(dep.available&&dep.building&&dep.missing,`${dep.id} does not say what each state means`);
  }
});

test('an asset with no registered backtest has no elements and inherits nothing',()=>{
  const p=harness();
  p.FLOW.asset='GOLD';
  p.FLOW.backtest=null;
  assert.equal(p.currentAsset().id,'GOLD');
  assert.equal(p.currentBacktest(),null);
  for(const view of p.VIEW){
    const report=p.elementReport(view.id);
    assert.equal(report.unregistered,true,view.id);
    assert.equal(report.status,'missing',view.id);
    assert.equal(report.deps.length,0,view.id);
    assert.match(p.elementSentence(report),/inherited/i,view.id);
  }
  assert.equal(p.summaryRows().length,0);
  // The same reader, pointed back at USD, still reads only USD evidence.
  p.FLOW.asset='USD';
  assert.equal(p.currentBacktest().id,'usd-25-factor-research');
  assert.ok(p.elementReport('strategy').deps.length>0);
});

test('the gatherer is reported until a verified deployment with evidence is published',()=>{
  const p=harness();
  const deps=()=>Object.fromEntries(
    p.elementReport('history').deps.filter(dep=>dep.gatherer).map(dep=>[dep.id,dep])
  );
  const deployment=()=>deps().gatherer;
  const dataset=()=>deps()['gatherer-data'];
  const set=doc=>{p.FLOW.gathererError=null;p.FLOW.gatherer=clone(doc);};

  // Not connected: the documented default. Absence is missing, never in progress, and it cannot make
  // either dependency - or the element above them - green.
  p.FLOW.gatherer=null;
  p.FLOW.gathererError=null;
  for(const dep of [deployment(),dataset()]){
    assert.equal(dep.status,'missing',dep.id);
    assert.equal(dep.state,'not_connected',dep.id);
    assert.match(dep.sentence,/Status connection missing/,dep.id);
    assert.match(dep.sentence,/not verified deployment/,dep.id);
  }

  // A file that exists but will not parse is invalid evidence, not absence and not progress.
  p.FLOW.gathererError='unreadable';
  assert.equal(deployment().status,'missing');
  assert.match(deployment().sentence,/Status evidence invalid/);
  assert.match(deployment().sentence,/could not read/);
  // A status written to another contract is refused rather than interpreted.
  p.FLOW.gathererError='unsupported';
  assert.match(deployment().sentence,/Status evidence invalid/);
  assert.match(deployment().sentence,/schema_version usd-l1-input-gatherer-status-v2/);
  assert.equal(deployment().status,'missing');
  assert.equal(dataset().status,'missing');

  // Identity is compared field by field. A matching assignment or dataset name cannot compensate for a
  // different research-specification version or a different executable model.
  set(cases.complete);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'available');
  set(cases.mismatched_identity);
  for(const dep of [deployment(),dataset()]){
    assert.equal(dep.status,'missing',dep.id);
    assert.equal(dep.state,'mismatched_identity',dep.id);
    assert.match(dep.sentence,/Research specification version: expected 0\.1\.0, received 0\.0\.9/,dep.id);
    assert.match(dep.sentence,/Executable model id: expected usd-layer1-challenger-v1, received usd-layer1-challenger/,dep.id);
    assert.match(dep.sentence,/matching names mean a compatible specification/,dep.id);
  }
  // Missing identity fields are refused as incomplete evidence, not treated as a match.
  const noAssignmentVersion=clone(cases.complete);
  delete noAssignmentVersion.identity.gatherer_assignment.version;
  set(noAssignmentVersion);
  for(const dep of [deployment(),dataset()]){
    assert.equal(dep.status,'missing',dep.id);
    assert.equal(dep.state,'identity_invalid',dep.id);
    assert.match(dep.sentence,/Gatherer assignment version: not published/,dep.id);
    assert.match(dep.sentence,/not established by a matching name/,dep.id);
  }
  // The source digest is hex, so case is not an identity difference.
  const upperDigest=clone(cases.complete);
  upperDigest.identity.research_specification.source_sha256=
    upperDigest.identity.research_specification.source_sha256.toUpperCase();
  set(upperDigest);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'available');
  // Non-hash identity strings are exact, so a padded version is a different version, not the same one.
  const paddedVersion=clone(cases.complete);
  paddedVersion.identity.gatherer_assignment.version+=' ';
  set(paddedVersion);
  for(const dep of [deployment(),dataset()]){
    assert.equal(dep.status,'missing',dep.id);
    assert.equal(dep.state,'mismatched_identity',dep.id);
    assert.match(dep.sentence,/Gatherer assignment version: expected v0\.1\.2, received v0\.1\.2 /,dep.id);
  }
  // The freeze date is compared like every other identity field.
  const wrongFreeze=clone(cases.complete);
  wrongFreeze.identity.executable_model.frozen_on='2026-11-11';
  set(wrongFreeze);
  for(const dep of [deployment(),dataset()]){
    assert.equal(dep.status,'missing',dep.id);
    assert.equal(dep.state,'mismatched_identity',dep.id);
    assert.match(dep.sentence,/Executable model frozen_on: expected 2026-11-10, received 2026-11-11/,dep.id);
  }

  // The committed example is self-reported and still building. Deployment availability is not established;
  // the explicit `building` state is reported as in progress, never verified. Only the dataset may also be
  // yellow, because it explicitly says it is building.
  p.FLOW.gathererError=null;
  p.FLOW.gatherer=example;
  assert.equal(deployment().status,'in_progress');
  assert.equal(deployment().state,'building');
  assert.match(deployment().sentence,/explicitly reports the gatherer as building/);
  assert.match(deployment().sentence,/not a verified deployment/);
  assert.equal(dataset().status,'in_progress');
  assert.equal(dataset().state,'building');
  assert.match(dataset().sentence,/explicitly reports the dataset as building/);

  // The session record is read field by field. A directional call never implies complete inputs,
  // verification or a scorable label, and no field is inferred from another.
  set(cases.deployed_incomplete);
  assert.equal(deployment().status,'available');
  assert.equal(deployment().state,'verified');
  assert.match(deployment().sentence,/identity fields match: specification 0\.1\.0 \/ assignment v0\.1\.2 \/ model usd-layer1-challenger-v1/);
  assert.equal(dataset().status,'in_progress');
  assert.equal(dataset().state,'building');
  assert.match(dataset().evidence.value,/3 of 8 model-required source series ready/);
  assert.match(dataset().evidence.value,/not ready:.*and 2 more/);
  assert.match(dataset().evidence.value,/requested period pending confirmation/);
  assert.match(dataset().sentence,/not every model-required source series is READY yet/);
  assert.match(dataset().sentence,/No session is recorded yet/);

  set(cases.partially_verified);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'available');
  assert.equal(dataset().state,'available');
  assert.match(dataset().evidence.value,/8 of 8 model-required source series ready/);
  assert.match(dataset().evidence.value,
    /2026-11-30: input INCOMPLETE \u00b7 verification PARTIALLY_VERIFIED \u00b7 decision DIRECTIONAL_CALL \u00b7 label SCORABLE/);
  assert.match(dataset().sentence,/input completeness INCOMPLETE, input verification PARTIALLY_VERIFIED/);
  assert.match(dataset().sentence,/decision status DIRECTIONAL_CALL, label availability SCORABLE/);
  assert.match(dataset().sentence,/four independent fields; none is inferred from another/);
  // The four fields are reported as published: the page does not substitute a no-call or an unscorable
  // label because the inputs are incomplete or only partly verified.
  assert.doesNotMatch(dataset().sentence,/NO_CALL|UNSCORABLE/);

  // Both dependencies are green only on a payload that satisfies each of them on its own terms; the
  // element above them is still missing for its own receipted mornings.
  set(cases.complete);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'available');
  assert.equal(dataset().state,'available');
  assert.match(dataset().evidence.value,/usd-l1-london-pit-conditional-dataset 2026-12-01-r1/);
  assert.match(dataset().evidence.value,/2024-12-01 to 2026-11-30, 521 sessions/);
  assert.match(dataset().sentence,/every model-required source series as READY/);
  assert.match(dataset().sentence,/input completeness COMPLETE, input verification VERIFIED/);
  assert.equal(p.elementReport('history').status,'missing');

  // Dataset completeness never stands in for deployment availability.
  const datasetOnly=clone(cases.complete);
  datasetOnly.deployment={verified:false,evidence:[]};
  set(datasetOnly);
  assert.equal(dataset().status,'available');
  assert.equal(deployment().status,'missing');
  assert.equal(deployment().state,'reported');
  // Deployment verification never stands in for dataset completeness.
  const deploymentOnly=clone(cases.complete);
  deploymentOnly.coverage.series=deploymentOnly.coverage.series.filter(entry=>entry.series!=='DGS2');
  deploymentOnly.coverage.ready_series=7;
  set(deploymentOnly);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'invalid');
  assert.match(dataset().sentence,/missing required source series fred:DGS2/);
  assert.match(dataset().sentence,/Extra or unrelated series cannot compensate/);
  assert.match(dataset().evidence.value,/7 of 8 model-required source series ready/);
  assert.match(dataset().evidence.value,/fred:DGS2/);

  // Coverage is identity-based. A missing model-required series cannot be replaced by an extra series that
  // is READY, however many extra series the status lists.
  const compensated=clone(cases.complete);
  compensated.coverage.series=compensated.coverage.series.filter(entry=>entry.series!=='DGS2');
  compensated.coverage.series.push({provider:'fred',series:'DGS10',status:'READY',start:'2024-10-28',end:'2026-11-30',sessions:521});
  compensated.coverage.ready_series=7;
  set(compensated);
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'invalid');
  assert.match(dataset().sentence,/fred:DGS2/);
  // An extra READY series does not change a complete required set: extras are ignored, not counted.
  const extraSeries=clone(cases.complete);
  extraSeries.coverage.series.push({provider:'fred',series:'DGS10',status:'READY',start:'2024-10-28',end:'2026-11-30',sessions:521});
  set(extraSeries);
  assert.equal(dataset().status,'available');
  assert.match(dataset().evidence.value,/8 of 8 model-required source series ready/);

  // A dataset that says `available` while publishing no usable coverage evidence is unproven, not green.
  const noCoverage=clone(cases.complete);
  noCoverage.coverage={};
  set(noCoverage);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'invalid');
  assert.match(dataset().sentence,/coverage\.required_series is undefined, expected 8/);
  assert.match(dataset().sentence,/coverage\.series is not an array/);
  assert.match(dataset().sentence,/A count alone does not establish a complete dataset/);
  // Coverage counts are integers, not numeric strings.
  const stringCoverage=clone(cases.complete);
  stringCoverage.coverage.required_series='8';
  stringCoverage.coverage.ready_series='8';
  set(stringCoverage);
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'invalid');
  assert.match(dataset().sentence,/coverage\.required_series is "8", expected 8/);
  assert.match(dataset().sentence,/coverage\.ready_series is not a non-negative integer/);

  // A READY entry with a short warm-up or session span is not complete coverage, even when the count says
  // 8 of 8. The page reads the declared start, end and 521-session cohort, not the count alone.
  const shortWarmup=clone(cases.complete);
  shortWarmup.coverage.series.find(entry=>entry.series==='DGS2').start='2024-10-29';
  set(shortWarmup);
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'invalid');
  assert.match(dataset().sentence,/fred:DGS2 starts 2024-10-29, after 2024-10-28/);
  const shortPeriod=clone(cases.complete);
  shortPeriod.coverage.series.find(entry=>entry.series==='DGS2').end='2026-11-27';
  set(shortPeriod);
  assert.equal(dataset().status,'missing');
  assert.match(dataset().sentence,/fred:DGS2 ends 2026-11-27, before 2026-11-30/);
  const shortSessions=clone(cases.complete);
  shortSessions.coverage.series.find(entry=>entry.series==='DGS2').sessions=520;
  set(shortSessions);
  assert.equal(dataset().status,'missing');
  assert.match(dataset().sentence,/fred:DGS2 covers 520 sessions, expected 521/);

  // A count that disagrees with the statuses is malformed evidence, not a complete dataset.
  const falseCount=clone(cases.complete);
  falseCount.coverage.series.find(entry=>entry.series==='DGS2').status='PARTIAL';
  set(falseCount);
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'invalid');
  assert.match(dataset().sentence,/coverage\.ready_series is 8, but 7 model-required source series are READY/);

  // A dataset must name itself, its version and its manifest digest before it can stand behind a
  // confirmed period; the deployment above it is unaffected.
  const noDatasetIdentity=clone(cases.complete);
  noDatasetIdentity.identity.dataset={id:null,version:null,manifest_sha256:null};
  set(noDatasetIdentity);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'dataset_identity_invalid');
  assert.match(dataset().sentence,/dataset id is not published/);
  assert.match(dataset().sentence,/manifest_sha256 is not a 64-character hex digest/);

  // An available dataset whose period is still the assignment's pending request cannot be green, and
  // the page does not infer bounds from the coverage it happens to see.
  const pendingPeriod=clone(cases.complete);
  pendingPeriod.period=clone(cases.deployed_incomplete.period);
  set(pendingPeriod);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'dataset_period_invalid');
  assert.match(dataset().sentence,/period\.mode is still REQUESTED_RANGE_PENDING_CONFIRMATION/);
  assert.match(dataset().sentence,/requested_period_confirmed is not true/);
  assert.match(dataset().sentence,/does not infer bounds from existing coverage/);
  // The confirmed bounds and session cohort must match the manifest exactly.
  const wrongSessions=clone(cases.complete);
  wrongSessions.period.sessions=520;
  set(wrongSessions);
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'dataset_period_invalid');
  assert.match(dataset().sentence,/period\.sessions is 520, expected 521/);
  const wrongEnd=clone(cases.complete);
  wrongEnd.period.end='2026-11-27';
  set(wrongEnd);
  assert.equal(dataset().status,'missing');
  assert.match(dataset().sentence,/period\.end is "2026-11-27", expected 2026-11-30/);

  // A session block outside the four published fields is invalid dataset evidence. The deployment stays
  // verified, because session evidence is dataset evidence.
  const badSession=clone(cases.complete);
  badSession.session_status.latest.label_availability='SCORABLE_MAYBE';
  set(badSession);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'session_invalid');
  assert.match(dataset().sentence,/label_availability is "SCORABLE_MAYBE"/);
  assert.match(dataset().sentence,/Missing inputs are not read as a no-call/);
  // Counts that do not add up to recorded_sessions are refused as well.
  const badCounts=clone(cases.complete);
  badCounts.session_status.counts.decision_status.NO_CALL=0;
  set(badCounts);
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'session_invalid');
  assert.match(dataset().sentence,/counts\.decision_status sums to 240, not recorded_sessions 521/);
  // A complete coverage count cannot stand in for a missing session record.
  const noSession=clone(cases.complete);
  delete noSession.session_status;
  set(noSession);
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'session_invalid');
  assert.match(dataset().sentence,/session_status is absent/);

  // A blocked gatherer is missing, not in progress.
  set(cases.blocked);
  assert.equal(deployment().status,'missing');
  assert.equal(deployment().state,'blocked');
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'blocked');

  // A state outside the three published values is not guessed at: both dependencies stay red.
  const queued=clone(cases.complete);
  queued.state='queued';
  set(queued);
  for(const dep of [deployment(),dataset()]){
    assert.equal(dep.status,'missing',dep.id);
    assert.equal(dep.state,'invalid',dep.id);
    assert.match(dep.sentence,/no state this page recognises/,dep.id);
  }
});

// The green rule is pinned to the executable model's real input contract, not to a series count. This test
// keeps the view's coverage plan, the retrieval artefact and the recorded specification digest aligned.
test('the coverage contract is the executable model input contract, source by source',()=>{
  const gatherer=manifest.build.gatherer;
  const contract=gatherer.coverage_contract;
  assert.equal(gatherer.identity.gatherer_assignment.version,'v0.1.2');
  assert.equal(contract.start,'2024-10-28');
  assert.equal(contract.end,'2026-11-30');
  assert.equal(contract.sessions,521);
  assert.equal(contract.session_basis,'confirmed_period');
  assert.equal(contract.source_series.length,8);
  const declared=contract.source_series.flatMap(source=>
    source.input_keys.map(key=>[key,`${source.provider}:${source.series}`]));
  assert.equal(declared.length,9,'the model consumes nine input keys');
  assert.equal(new Set(declared.map(([key])=>key)).size,9,'an input key is declared twice');
  const retrieval=JSON.parse(fs.readFileSync(path.join(root,'data/usd-layer1-backtester/input-retrieval-v1.json'),'utf8'));
  const model=retrieval.models.challenger_v1;
  assert.equal(model.identity,'usd-layer1-challenger-v1');
  assert.equal(model.contract_version,'usd-l1-model-input-contract-v2');
  assert.deepEqual(
    model.keys.map(key=>[key.key,`${key.source.provider}:${key.source.series}`]).sort(),
    declared.sort(),
    'the view plan and the executable model disagree about an input key or its source series'
  );
  assert.equal(gatherer.provenance.executable_model_input_contract,
    'data/usd-layer1-backtester/input-retrieval-v1.json#models.challenger_v1.keys');
  const run=JSON.parse(fs.readFileSync(path.join(root,'data/usd-layer1-backtester/run-v1.json'),'utf8'));
  assert.equal(gatherer.identity.research_specification.source_sha256,
    run.factor_review.registration.output.content_sha256,
    'the pinned specification digest must be the one the recorded registration used');
  assert.ok(gatherer.provenance.research_specification_digest_recorded_by.includes(
    'data/usd-layer1-backtester/run-v1.json#factor_review.registration.output.content_sha256'));
  assert.match(gatherer.provenance.assignment_package,
    /usd-l1-london-pit-conditional\/v0\.1\.2$/);
});

test('the gatherer is a dependency of the tree, not a second tree',()=>{
  const p=harness();
  const declared=Object.entries(manifest.build.assets[0].backtests[0].elements)
    .filter(([,element])=>element.dependencies.some(dep=>dep.gatherer))
    .map(([id])=>id);
  assert.deepEqual(declared,['required','history']);
  for(const id of declared){
    const gatherer=p.elementReport(id).deps.filter(item=>item.gatherer);
    assert.deepEqual(gatherer.map(dep=>dep.id),['gatherer','gatherer-data']);
    assert.deepEqual(gatherer.map(dep=>dep.kind),['deployment','dataset']);
    assert.deepEqual(gatherer.map(dep=>dep.label),['Historical data gatherer','Gatherer dataset']);
  }
});

test('the 25-factor research option is bound to an exact model identity',()=>{
  const p=harness();
  const backtest=p.currentBacktest();
  assert.equal(backtest.id,'usd-25-factor-research');
  const report=p.elementReport('strategy');
  const deps=Object.fromEntries(report.deps.map(dep=>[dep.id,dep]));
  // The chain is: the label names a registered backtest, the specification names the research candidate,
  // and the model identity in that same artefact is the one the execution evidence registers.
  assert.equal(p.FLOW.sources.spec.spec.id,'USD-L1-LONDON-PIT-CONDITIONAL');
  assert.equal(p.FLOW.sources.spec.spec.specification_version,'0.1.0');
  assert.equal(p.FLOW.sources.spec.spec.model,'usd-layer1-challenger-v1');
  assert.equal(
    p.FLOW.sources.evidence.identities.selected.find(item=>item.key==='challenger_v1').id,
    'usd-layer1-challenger-v1'
  );
  for(const id of ['spec-id','spec-version','model-identity']){
    assert.equal(deps[id].status,'available',id);
    assert.equal(deps[id].state,'complete',id);
  }
  // The dependency's own evidence value is read through the nested `spec` object, so the card can show
  // what identity the build is bound to rather than an empty evidence field.
  assert.equal(deps['spec-id'].evidence.value,'USD-L1-LONDON-PIT-CONDITIONAL');
  assert.equal(deps['spec-version'].evidence.value,'0.1.0');
  assert.equal(deps['model-identity'].evidence.value,'usd-layer1-challenger-v1');
  assert.equal(deps.adjudication.evidence.value,false);
  assert.match(deps['spec-id'].sentence,/USD-L1-LONDON-PIT-CONDITIONAL/);
  assert.match(deps['spec-version'].sentence,/0\.1\.0/);
  assert.match(deps['model-identity'].sentence,/usd-layer1-challenger-v1/);
  // Identity is not validation: the candidate's own adjudication blocks the strategy.
  assert.equal(deps.adjudication.status,'missing');
  assert.equal(deps.adjudication.state,'blocked');
  assert.match(deps.adjudication.sentence,/CONFIG_BLOCKED/);
  assert.match(deps.adjudication.sentence,/rule_defined No/);
  assert.equal(report.status,'missing');
  assert.match(p.elementSentence(report),/Candidate adjudication/);
});

test('each dependency names the artefact, field, value and stamp it was read from',()=>{
  const p=harness();
  const children=p.elementReport('call').deps.find(dep=>dep.id==='children');
  assert.equal(children.evidence.label,'Fresh-call proof');
  assert.equal(children.evidence.path,'live_call.child_executions[model=challenger].execution_id');
  assert.equal(children.status,'available');
  assert.ok(children.evidence.value);
  assert.ok(children.evidence.stamp);
  const receipts=p.elementReport('history').deps.find(dep=>dep.id==='receipts');
  assert.equal(receipts.status,'missing');
  assert.equal(receipts.evidence.value,0);
  assert.match(receipts.sentence,/0 of 725/);
});

test('the summary keeps engine software, dataset and completed backtest apart',()=>{
  const p=harness();
  const rows=p.summaryRows();
  assert.deepEqual(rows.map(row=>row.id),['software','dataset','backtest']);
  const byId=Object.fromEntries(rows.map(row=>[row.id,row]));
  assert.equal(byId.software.status,'available');
  assert.equal(byId.dataset.status,'in_progress');
  assert.equal(byId.backtest.status,'missing');
  assert.match(byId.dataset.sentence,/0 carry a retrieval receipt/);
  assert.match(byId.backtest.sentence,/Ready: 0\./);
});

test('the tree states today what the published evidence says',()=>{
  const p=harness();
  const statuses=Object.fromEntries(p.VIEW.map(view=>[view.id,p.elementReport(view.id).status]));
  assert.deepEqual(statuses,{
    strategy:'missing',required:'missing',history:'missing',validate:'missing',blocked:'available',
    call:'available',matrix:'missing',prices:'missing',baseline:'available',results:'missing'
  });
  const sentences=Object.fromEntries(p.VIEW.map(view=>[view.id,p.elementSentence(p.elementReport(view.id))]));
  assert.match(sentences.strategy,/Candidate adjudication/);
  assert.match(sentences.history,/0 of 725 mornings are receipted/);
  assert.match(sentences.matrix,/11 of 24 cells are blocked/);
  assert.match(sentences.prices,/bid and ask for 0 of 4 instruments/);
  assert.match(sentences.results,/no completed backtest exists to publish/);
  // The required card's own availability row is green on reconstruction evidence, and the card is still
  // held back by the gatherer connection this harness does not load. Both facts are asserted rather than
  // one standing in for the other.
  const requiredDeps=Object.fromEntries(p.elementReport('required').deps.map(dep=>[dep.id,dep]));
  assert.equal(requiredDeps.captures.status,'available');
  assert.equal(requiredDeps.captures.state,'complete');
  assert.match(requiredDeps.captures.sentence,/places it before the cutoff/);
  assert.equal(requiredDeps.gatherer.status,'missing');
  assert.match(sentences.required,/Status connection missing/);
});

// The distinction the page must never collapse: a historical reconstruction is admissible on its source's
// declared publication clock, while a capture taken after the cutoff is a recent download and evidences
// nothing. Each case is driven through the committed manifest and the committed retrieval artefact.
test('the required card tells a reconstruction and a recent download apart',()=>{
  const cases={
    historical_availability_supported:'available',
    contemporaneous_availability_established:'available',
    recent_download_only:'missing',
    not_established:'missing'
  };
  for(const [state,expected] of Object.entries(cases)){
    const p=harness();
    p.FLOW.sources.retrieval.models.challenger_v1.availability.state=state;
    const captures=p.elementReport('required').deps.find(dep=>dep.id==='captures');
    assert.equal(captures.status,expected,`${state} should read ${expected}`);
    assert.equal(captures.evidence.path,'models.challenger_v1.availability.state');
  }
  const p=harness();
  const captures=p.elementReport('required').deps.find(dep=>dep.id==='captures');
  assert.equal(captures.evidence.value,'historical_availability_supported');
  assert.match(captures.sentence,/A reconstruction owes no receipt/);
  assert.match(captures.sentence,/recent downloads, not as evidence/);
});

test('missing or unreadable evidence never produces a green element or a green summary',()=>{
  const p=harness(false);
  p.FLOW.sources={};
  p.FLOW.failed=Object.keys(manifest.sources);
  p.FLOW.gathererError='unreadable';
  for(const view of p.VIEW){
    const report=p.elementReport(view.id);
    assert.notEqual(report.status,'available',view.id);
    for(const dep of report.deps) assert.notEqual(dep.status,'available',`${view.id}/${dep.id}`);
  }
  for(const row of p.summaryRows()) assert.notEqual(row.status,'available',row.id);
});
