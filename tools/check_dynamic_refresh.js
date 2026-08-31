'use strict';

const fs = require('fs');

const schemesPath = 'public/schemes.json';
const servicesPath = 'public/services.json';

const schemesPayload = JSON.parse(fs.readFileSync(schemesPath, 'utf8'));
const servicesPayload = JSON.parse(fs.readFileSync(servicesPath, 'utf8'));

const schemes = Array.isArray(schemesPayload)
  ? schemesPayload
  : schemesPayload.schemes;

const services = Array.isArray(servicesPayload)
  ? servicesPayload
  : servicesPayload.services;

if (!Array.isArray(schemes) || !Array.isArray(services)) {
  throw new Error('Unexpected schemes/services JSON structure.');
}

const scheme = schemes[0];
const service = services[0];

if (!scheme?.name || !service?.name) {
  throw new Error('Could not identify first scheme/service.');
}

console.log('ORIGINAL_SCHEME_NAME=', scheme.name);
console.log('ORIGINAL_SERVICE_NAME=', service.name);
console.log('SCHEME_ID=', scheme.id);
console.log('SERVICE_ID=', service.id);
console.log('NOTE=Do not save this script result as a permanent data change yet.');