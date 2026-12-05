// Exact provider version: use its original review pipeline methods without loading unrelated filters/compositing.
// Frozen historical audit modules keep their original full-provider entry.
import assert from 'node:assert/strict';
import metadata from 'sharp/package.json' with {type:'json'};
import Sharp from 'sharp/lib/constructor.js';
import input from 'sharp/lib/input.js';
import resize from 'sharp/lib/resize.js';
import colour from 'sharp/lib/colour.js';
import channel from 'sharp/lib/channel.js';
import output from 'sharp/lib/output.js';
import utility from 'sharp/lib/utility.js';
assert.equal(metadata.version, '0.34.5', 'review image provider version differs');
input(Sharp);
resize(Sharp);
colour(Sharp);
channel(Sharp);
output(Sharp);
utility(Sharp);
export default Sharp;
