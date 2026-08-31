'use strict';
const assert = require('assert');
const { handleDicQuery, findDistrictFromQuestion } = require('../services/districtHandler');
const services = require('../public/services.json').services;

const directory = services.find(s => s?.record_type === 'Service' && s?.service_subtype === 'district_directory');
assert(directory, 'district directory service should exist in services.json');
const firstDistrict = directory.districts?.find(d => d?.dic?.office_name) || directory.districts?.[0];
assert(firstDistrict?.name, 'district directory must contain at least one district');
assert(firstDistrict?.dic?.office_name, 'test fixture must use a district with verified DIC details');

const result = handleDicQuery(
  'DIC information',
  { userProfile: { district: firstDistrict.name }, services },
  'hi'
);

assert.strictEqual(result.mode, 'dic_info');
assert(result.service, 'district directory service must be returned from data');
assert(result.reply.includes(firstDistrict.dic?.office_name || firstDistrict.name), 'reply should use directory data');
console.log(`✅ District directory generic resolution: ${firstDistrict.name}`);
console.log('✅ Runtime DIC lookup does not require a hardcoded DIRECTORY-001 ID');

for (const name of ['Jaunpur','Varanasi','Ghazipur','Chandauli']) { const d=findDistrictFromQuestion(`${name} ka DIC address batao`, services); assert(d?.dic?.address, `Missing direct district resolution: ${name}`); }
console.log('✅ Direct DIC natural-language resolution: 4/4 PASS');
