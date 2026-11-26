import {registerQualificationPhaseContract} from './helpers/qualification-phase-contract.mjs';
import {validateParameter60NativeProof} from '../lib/ai-painter-decode1-entry-qualification-owned-worker-v2.mjs';

registerQualificationPhaseContract({
  version:'v1',
  facadeUrl:new URL('../lib/ai-painter-qualification-phase-runtime-v1.mjs',import.meta.url),
  workerExport:'runDecode1EntryQualificationOwnedWorkerV2',
  validateParameter60NativeProof
});
