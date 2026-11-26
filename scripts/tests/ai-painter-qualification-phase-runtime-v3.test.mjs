import {registerQualificationPhaseContract} from './helpers/qualification-phase-contract.mjs';
import {validateParameter60NativeProof} from '../lib/ai-painter-decode1-entry-qualification-owned-worker-v4.mjs';

registerQualificationPhaseContract({
  version:'v3',
  facadeUrl:new URL('../lib/ai-painter-qualification-phase-runtime-v3.mjs',import.meta.url),
  workerExport:'runDecode1EntryQualificationOwnedWorkerV4',
  validateParameter60NativeProof
});
