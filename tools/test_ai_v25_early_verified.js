'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const api = fs.readFileSync(path.join(root, 'routes', 'api.js'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'public', 'script-improved.js'), 'utf8');
const verified = api.indexOf("writeEvent('verified', { reply: verifiedReplyEarly");
const streamCall = api.indexOf('streamVerifiedResponse(');
const uiShow = ui.indexOf('const showStreamingText = () =>');
const uiVerified = ui.indexOf("showStreamingText();", ui.indexOf("if (eventName === 'verified')"));
if (verified < 0 || streamCall < 0 || verified > streamCall) process.exit(1);
if (uiShow < 0 || uiVerified < 0) process.exit(1);
console.log('AI V25 early verified presentation contract: PASS');
