const fs = require('fs');
const path = require('path');
const { searchScheme } = require('../services/search');

describe('searchScheme relevance', () => {
  let schemes;

  beforeAll(() => {
    const filePath = path.join(__dirname, '..', 'public', 'schemes.json');
    const raw = fs.readFileSync(filePath, 'utf8');
    schemes = JSON.parse(raw);
  });

  it('finds the handloom/weaver-specific scheme for a targeted query', () => {
    const result = searchScheme('SC weaver scheme for handloom', schemes);
    expect(result).not.toBeNull();
    expect(result.name).toMatch(/Handloom|Weaver|Bunkar/i);
  });

  it('finds the solar scheme for a powerloom weaver query', () => {
    const result = searchScheme('solar subsidy for powerloom weaver', schemes);
    expect(result).not.toBeNull();
    expect(result.name).toMatch(/Solar|Bunkar|Weaver|Powerloom/i);
  });
});
