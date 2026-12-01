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
  assert.match(deployment().sentence,/schema_version usd-l1-input-gatherer-status-v1/);
  assert.equal(deployment().status,'missing');
  assert.equal(dataset().status,'missing');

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

  // A claim of verification with no evidence behind it is invalid, never verified.
  p.FLOW.gatherer={...example,state:'available',deployment:{verified:true,evidence:[]}};
  assert.equal(deployment().status,'missing');
  assert.match(deployment().sentence,/Status evidence invalid/);
  // `available` with the example's 0 of 17 coverage is invalid evidence for the dataset.
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'invalid');
  assert.match(dataset().sentence,/fewer ready series than required/);

  // Deployment and dataset are separate: a verified deployment is green while its unfinished dataset is
  // still yellow, and the element stays missing for its own dependency.
  p.FLOW.gatherer={...example,state:'building',deployment:{verified:true,evidence:['execution 9001']}};
  assert.equal(deployment().status,'available');
  assert.equal(deployment().state,'verified');
  assert.equal(dataset().status,'in_progress');
  assert.equal(p.elementReport('history').status,'missing');

  // The only path to a green dataset is `available` *and* coverage that shows every required series.
  const complete={...example,state:'available',
    deployment:{verified:true,evidence:['execution 9001']},
    coverage:{...example.coverage,ready_series:example.coverage.required_series}};
  p.FLOW.gatherer=complete;
  assert.equal(deployment().status,'available');
  assert.equal(dataset().status,'available');
  assert.equal(dataset().state,'available');
  assert.match(dataset().sentence,/every required series collected/);
  assert.equal(p.elementReport('history').status,'missing');

  // A complete coverage count with no verified deployment keeps the dataset green and the deployment red:
  // dataset completeness never stands in for deployment availability.
  p.FLOW.gatherer={...complete,deployment:{verified:false,evidence:[]}};
  assert.equal(dataset().status,'available');
  assert.equal(deployment().status,'missing');
  assert.equal(p.elementReport('history').status,'missing');

  // `available` with no coverage at all is unproven, not green.
  p.FLOW.gatherer={...complete,coverage:{}};
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'invalid');
  assert.match(dataset().sentence,/no usable coverage count/);

  // A blocked gatherer is missing, not in progress.
  p.FLOW.gatherer={...example,state:'blocked'};
  assert.equal(deployment().status,'missing');
  assert.equal(deployment().state,'blocked');
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'blocked');

  // A state outside the three published values is not guessed at: both dependencies stay red.
  p.FLOW.gatherer={...example,state:'queued'};
  assert.equal(deployment().status,'missing');
  assert.equal(deployment().state,'reported');
  assert.match(deployment().sentence,/does not verify a deployment/);
  assert.equal(dataset().status,'missing');
  assert.equal(dataset().state,'invalid');
  assert.match(dataset().sentence,/no state this page recognises/);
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
  assert.match(sentences.required,/0 captures/);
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
