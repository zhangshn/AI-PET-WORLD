import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

// Run the actual bounded cleanup callbacks with private state and fake timers.
// No owner, child process, registry or GPU is started.
const names=['decode1-entry-weight','ecology-decode1','ecology','ecology-terrain-detail','object-support-structure'];
function callbacks(name){
  const url=new URL('../lib/ai-painter-'+name+'-quality-owned-native-v1.mjs',import.meta.url);
  const source=fs.readFileSync(url,'utf8'),tree=ts.createSourceFile(url.pathname,source,ts.ScriptTarget.Latest,true);
  const found={};
  function visit(node){
    if(ts.isBinaryExpression(node)&&node.left.getText(tree)==='stopPrepareDeadline'&&ts.isCallExpression(node.right)){
      assert.equal(node.right.expression.getText(tree),'setTimeout');assert.equal(node.right.arguments[1].getText(tree),'2000');
      assert.equal(found.deadline,undefined);found.deadline=node.right.arguments[0].getText(tree);
    }
    if(ts.isCallExpression(node)&&node.expression.getText(tree)==='child.once'&&node.arguments[0]?.text==='close'){
      assert.equal(found.close,undefined);found.close=node.arguments[1].getText(tree);
    }
    if(ts.isExpressionStatement(node)&&node.expression.getText(tree).startsWith('Promise.resolve().then(()=>stopControl.preparePending())')){
      assert.equal(found.prepare,undefined);found.prepare=node.expression.getText(tree);
    }
    ts.forEachChild(node,visit);
  }
  visit(tree);assert.equal(typeof found.deadline,'string');assert.equal(typeof found.close,'string');assert.equal(typeof found.prepare,'string');return found;
}
function invoke(source,thrown,shouldThrow){
  const calls=[],primary=new Error('existing primary failure');
  const context={
    stopControl:{dispose(){calls.push('dispose');if(shouldThrow)throw thrown;}},
    operatorStopControl:{available:true,status:'same_retained_call_control_active',callId:'fixture-call'},
    primaryError:primary,stopFastTimer:'fast',stopSlowTimer:'slow',stopPrepareDeadline:'prepare',
    clearInterval:id=>calls.push('interval:'+id),clearTimeout:id=>calls.push('timeout:'+id),
    closed:false,pending:'',settled:false,cpuInputs:null,finish:()=>calls.push('finish')
  };
  runInNewContext('('+source+')()',context);
  assert.equal(context.primaryError,primary);assert.equal(context.operatorStopControl.callId,'fixture-call');
  assert.equal(calls.filter(c=>c==='dispose').length,1);
  assert(calls.includes('interval:fast'));assert(calls.includes('interval:slow'));
  return {context,calls};
}
for(const name of names){
  const real=callbacks(name);
  test(name+' async stop preparation records original rejection and always releases preparation state',async()=>{
    for(const thrown of [new Error('x'.repeat(600)),'string failure',null,undefined]){
      const cleared=[],primary=new Error('existing execution failure');
      const context={stopControl:{preparePending:async()=>{throw thrown;}},
        operatorStopControl:{available:true,status:'same_retained_call_control_active',callId:'fixture-call'},
        primaryError:primary,stopPreparing:true,stopPrepareDeadline:'prepare',
        clearTimeout:id=>cleared.push(id)};
      await runInNewContext(real.prepare,context);
      assert.equal(context.operatorStopControl.lastPrepareError,String(thrown?.message??thrown).slice(0,256));
      assert.equal(context.operatorStopControl.callId,'fixture-call');
      assert.equal(context.operatorStopControl.available,true);
      assert.equal(context.primaryError,primary);assert.equal(context.stopPreparing,false);
      assert.deepEqual(cleared,['prepare']);
    }
    const cleared=[],context={stopControl:{preparePending:async()=>({ok:true})},
      operatorStopControl:{available:true,status:'same_retained_call_control_active'},
      stopPreparing:true,stopPrepareDeadline:'prepare',clearTimeout:id=>cleared.push(id)};
    await runInNewContext(real.prepare,context);
    assert.equal(Object.hasOwn(context.operatorStopControl,'lastPrepareError'),false);
    assert.equal(context.stopPreparing,false);assert.deepEqual(cleared,['prepare']);
  });
  for(const kind of ['deadline','close']){
    test(name+' '+kind+' successful disposal keeps normal termination behavior',()=>{
      const {context,calls}=invoke(real[kind],null,false);
      assert.equal(Object.hasOwn(context.operatorStopControl,'disposeError'),false);
      if(kind==='deadline'){
        assert.equal(context.operatorStopControl.available,false);assert.equal(context.operatorStopControl.status,'unavailable_prepare_deadline');
        assert(!calls.includes('finish'));
      }else{assert.equal(context.closed,true);assert(calls.includes('timeout:prepare'));assert(calls.includes('finish'));}
    });
    test(name+' '+kind+' records bounded cleanup failures including non-Error values and still stops timers',()=>{
      for(const thrown of [new Error('x'.repeat(600)),'string failure',null,undefined]){
        const {context,calls}=invoke(real[kind],thrown,true);
        assert.equal(context.operatorStopControl.disposeError,String(thrown?.message??thrown).slice(0,256));
        if(kind==='deadline'){
          assert.equal(context.operatorStopControl.available,false);assert.equal(context.operatorStopControl.status,'unavailable_prepare_deadline');
        }else{assert.equal(context.closed,true);assert(calls.includes('finish'));}
      }
    });
  }
}
