const fs = require('fs');
const path = require('path');
const assert = require('assert');

const apiPath = path.join(__dirname, '..', 'routes', 'api.js');
const source = fs.readFileSync(apiPath, 'utf8');

assert.ok(source.includes("res.on('close', onResponseClose)"), 'stream disconnect watcher must use response close');
assert.ok(!source.includes("req.on('close', onClose)"), 'must not abort streaming from request close');
assert.ok(source.includes('if (!res.writableEnded && !res.destroyed) res.end();'), 'stream path must always end the SSE response');
assert.ok(source.includes("res.off('close', onResponseClose)"), 'response close listener must be removed');
console.log('AI STREAM ABORT REGRESSION: 4/4 PASS');
