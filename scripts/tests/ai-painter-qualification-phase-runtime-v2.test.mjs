import {registerQualificationPhaseContract} from './helpers/qualification-phase-contract.mjs';
import {validateParameter60NativeProof} from '../lib/ai-painter-decode1-entry-qualification-owned-worker-v3.mjs';

registerQualificationPhaseContract({
  version:'v2',
  facadeUrl:new URL('../lib/ai-painter-qualification-phase-runtime-v2.mjs',import.meta.url),
  workerExport:'runDecode1EntryQualificationOwnedWorkerV3',
  validateParameter60NativeProof
});
