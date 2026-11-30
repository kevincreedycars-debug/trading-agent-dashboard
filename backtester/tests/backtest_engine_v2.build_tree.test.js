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

test('every dependency reads a declared artefact, and the gatherer is the one exception',()=>{
  const deps=Object.values(manifest.build.assets[0].backtests[0].elements).flatMap(element=>element.dependencies);
  assert.ok(deps.length>=30);
  for(const dep of deps){
    if(dep.gatherer){assert.equal(dep.source,undefined,dep.id);assert.ok(dep.label,dep.id);continue;}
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
  const gatherer=()=>p.elementReport('history').deps.find(dep=>dep.gatherer);

  // Not connected: the documented default, and never green.
  p.FLOW.gatherer=null;
  p.FLOW.gathererFailed=false;
  assert.equal(gatherer().status,'in_progress');
  assert.equal(gatherer().state,'not_connected');
  assert.match(gatherer().sentence,/not verified|verifies that it is deployed/i);

  // A file that exists but will not parse is called unreadable, not absent.
  p.FLOW.gathererError='unreadable';
  assert.match(gatherer().sentence,/could not read/i);
  // A status written to another contract is refused rather than interpreted.
  p.FLOW.gathererError='unsupported';
  assert.match(gatherer().sentence,/schema_version usd-l1-input-gatherer-status-v1/);
  assert.equal(gatherer().status,'in_progress');

  // The committed example is self-reported, so it stays in progress.
  p.FLOW.gathererError=null;
  p.FLOW.gatherer=example;
  assert.equal(gatherer().status,'in_progress');
  assert.equal(gatherer().state,'reported');
  assert.match(gatherer().sentence,/not verified deployment/i);

  // A claim of verification with no evidence behind it reads as self-reported, never as verified.
  p.FLOW.gatherer={...example,state:'available',deployment:{verified:true,evidence:[]}};
  assert.equal(gatherer().status,'in_progress');
  assert.equal(gatherer().state,'reported');

  // Verified, with evidence, and available: the only path to a green gatherer.
  p.FLOW.gatherer={...example,state:'available',deployment:{verified:true,evidence:['execution 9001 names the publisher']}};
  assert.equal(gatherer().status,'available');
  assert.equal(gatherer().state,'available');

  // A verified deployment that has not finished still cannot be green.
  const partial={...example,state:'building',deployment:{verified:true,evidence:['execution 9001']}};
  p.FLOW.gatherer=partial;
  assert.equal(gatherer().status,'in_progress');

  // A blocked gatherer is missing, not in progress.
  p.FLOW.gatherer={...example,state:'blocked'};
  assert.equal(gatherer().status,'missing');
  assert.equal(gatherer().state,'blocked');
});

test('the gatherer is a dependency of the tree, not a second tree',()=>{
  const p=harness();
  const declared=Object.entries(manifest.build.assets[0].backtests[0].elements)
    .filter(([,element])=>element.dependencies.some(dep=>dep.gatherer))
    .map(([id])=>id);
  assert.deepEqual(declared,['required','history']);
  for(const id of declared){
    const dep=p.elementReport(id).deps.find(item=>item.gatherer);
    assert.equal(dep.id,'gatherer');
    assert.equal(dep.label,'Historical data gatherer');
  }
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
    strategy:'available',required:'missing',history:'missing',validate:'missing',blocked:'available',
    call:'available',matrix:'missing',prices:'missing',baseline:'available',results:'missing'
  });
  const sentences=Object.fromEntries(p.VIEW.map(view=>[view.id,p.elementSentence(p.elementReport(view.id))]));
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
