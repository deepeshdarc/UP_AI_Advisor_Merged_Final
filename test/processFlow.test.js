const { mainHandler } = require('../services/mainHandler');


describe('V14 process and age safety', () => {
  test('scheme process returns ProcessFlow component and data', async () => {
    const r = await mainHandler('PMEGP process kya hai', 'hi', {});
    expect(r.mode).toBe('process');
    expect(r.component).toBe('ProcessFlow');
    expect(Array.isArray(r.data?.steps)).toBe(true);
  });


  test('MYSY preserves its canonical seven-step process', async () => {
    const r = await mainHandler('Mukhyamantri Yuva Swarojgar Yojana (MYSY) process kya hai', 'en', {});
    expect(r.mode).toBe('process');
    expect(r.component).toBe('ProcessFlow');
    expect(r.data?.exact).toBe(true);
    expect(r.data?.steps).toHaveLength(7);
    expect(r.data?.steps[6]).toMatch(/reviewed by the department/i);
  });

  test('template-guided process uses the canonical resolver', async () => {
    const r = await mainHandler('ODOP CFC process kya hai', 'en', {});
    expect(r.mode).toBe('process');
    expect(r.component).toBe('ProcessFlow');
    expect(Array.isArray(r.data?.steps)).toBe(true);
    expect(r.data?.steps.length).toBeGreaterThan(0);
    expect(r.data?.exact).toBe(false);
    expect(r.data?.templateId).toBe('odop_cfc');
  });


  test('data-backed specialized processes preserve their canonical exact/guided status', async () => {
    const { getSchemes, getServices } = require('../services/schemeData');
    const { getProcessDefinition } = require('../services/processTemplateService');
    const records = [...await getSchemes(), ...await getServices()];
    const cases = [
      ['Mukhyamantry Yuva Udyami Vikas Abhiyan (CM-YUVA) process', 'CREDIT-001'],
      ['ODOP Margin Money Scheme process', 'CREDIT-003'],
      ['Vishwakarma Shram Samman Yojana (VSSY) process', 'CAP-001'],
      ['ODOP Training and Toolkit Scheme process', 'CAP-002'],
      ['MSE-CDP process', 'INFRA-004']
    ];
    for (const [question, id] of cases) {
      const raw = records.find(x => String(x.id || x.scheme_id) === id);
      const definition = getProcessDefinition(raw, records);
      const r = await mainHandler(question, 'en', {});
      expect(r.mode).toBe('process');
      expect(r.component).toBe('ProcessFlow');
      expect(r.data?.exact).toBe(Boolean(definition?.isExact));
      if (definition?.isExact) {
        expect(r.data?.steps?.length || 0).toBeGreaterThan(0);
        expect(r.data?.processSource || r.data?.source || r.data?.officialSource || raw?.process_source || raw?.source_url).toBeTruthy();
      } else {
        expect(r.data?.templateId).toBeTruthy();
      }
    }
  });

  test('official portal is informational, not process', async () => {
    const { buildPortalResponse } = require('../services/responseBuilders');
    const r = buildPortalResponse({ name: 'Test', official_portal: 'https://example.gov.in' }, 'en');
    expect(r.mode).toBe('info_get');
  });
});
