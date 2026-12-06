import assert from 'node:assert/strict';
import sharp from 'sharp';

assert.equal(sharp.versions.sharp, '0.35.6', 'review image provider version differs');
export default sharp;
