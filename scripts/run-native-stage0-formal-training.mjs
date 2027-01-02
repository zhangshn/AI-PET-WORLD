import {nativeStage0ServiceCommand} from './lib/native-stage0-formal-service.mjs'

try {
  if(process.argv[2]==='--v32'){
    const {jointCommand}=await import('./lib/native-stage0-joint-v32.mjs')
    console.log(JSON.stringify(await jointCommand(process.argv[3],process.argv.slice(4))))
  }else if(process.argv[2]==='--v31'){
    const {order}=await import('./lib/native-stage0-order-v31.mjs')
    const action=process.argv[3]
    const {anchor}=order(action==='register')
    if(['register','readback'].includes(action))console.log(JSON.stringify(anchor))
    else {
      const {jointCommand}=await import('./lib/native-stage0-joint-v31.mjs')
      console.log(JSON.stringify(await jointCommand(action,process.argv.slice(4))))
    }
  }else console.log(JSON.stringify(await nativeStage0ServiceCommand(...process.argv.slice(2))))
} catch(error) {
  console.error(error.stack??error)
  process.exitCode=1
}
