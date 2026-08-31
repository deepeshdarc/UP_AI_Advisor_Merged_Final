const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const writeJson = (p, data) => fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n', 'utf8');

const schemesPath = path.join(root, 'public', 'schemes.json');
const districtsPath = path.join(root, 'public', 'districts.json');
const schemesDoc = readJson(schemesPath);
const districtsDoc = readJson(districtsPath);
const schemes = schemesDoc.schemes;
const byId = new Map(schemes.map(s => [s.id, s]));

// Only values confirmed against current official web sources are changed here.
const verified = {
  'CREDIT-002': {
    official_portal: 'https://msme1connect.up.gov.in/scheme-list/mukhyamantri-yuva-swarojgar-yojana',
    source_url: 'https://msme1connect.up.gov.in/scheme-list/mukhyamantri-yuva-swarojgar-yojana',
    go_link: 'https://msme1connect.up.gov.in/scheme-list/mukhyamantri-yuva-swarojgar-yojana',
    process_source: 'https://msme1connect.up.gov.in/scheme-list/mukhyamantri-yuva-swarojgar-yojana',
    process_verification: 'official_current_scheme_page',
    process_verified_date: '2026-08-31',
  },
  'CAP-001': {
    official_portal: 'https://msme1connect.up.gov.in/scheme-list/vishwakarma-shram-samman-yojana',
    source_url: 'https://msme1connect.up.gov.in/scheme-list/vishwakarma-shram-samman-yojana',
    go_link: 'https://msme1connect.up.gov.in/scheme-list/vishwakarma-shram-samman-yojana',
    process_source: 'https://msme1connect.up.gov.in/scheme-list/vishwakarma-shram-samman-yojana',
    process_verification: 'official_current_scheme_page',
    process_verified_date: '2026-08-31',
    training_details: '6 दिन का प्रशिक्षण; आधुनिक तकनीक के टूलकिट का प्रावधान।',
  },
  'CAP-002': {
    official_portal: 'https://www.diupmsme.upsdc.gov.in/',
    source_url: 'https://msme1connect.up.gov.in/GovernmentScheme/GovernmentScheme638769666097415675.pdf',
    go_link: 'https://msme1connect.up.gov.in/GovernmentScheme/GovernmentScheme638769666097415675.pdf',
    process_source: 'https://msme1connect.up.gov.in/GovernmentScheme/GovernmentScheme638769666097415675.pdf',
    process_verification: 'official_current_scheme_pdf',
    process_verified_date: '2026-08-31',
    training_details: '10 दिनों का निःशुल्क, गैर-आवासीय प्रशिक्षण; ₹200 प्रति दिन मानदेय; प्रशिक्षण के बाद संबंधित उन्नत टूलकिट का प्रावधान।',
    required_documents: ['पहचान प्रमाण (आधार/मतदाता पहचान आदि)', 'आयु प्रमाण', 'जाति प्रमाणपत्र (जहाँ लागू हो)', 'दिव्यांगता प्रमाणपत्र (जहाँ लागू हो)', 'अन्य आवश्यक दस्तावेज़ (जहाँ लागू हो)'],
    application_process: [
      'DI UP / Directorate of Industries portal पर आवेदन करें।',
      'नया उपयोगकर्ता होने पर प्रोफ़ाइल बनाएं या मौजूदा प्रोफ़ाइल से लॉगिन करें।',
      'ODOP Training and Toolkit Scheme चुनकर मांगी गई जानकारी और दस्तावेज़ जमा करें।'
    ],
    application_process_hi: [
      'डीआई यूपी / उद्योग एवं उद्यम प्रोत्साहन निदेशालय पोर्टल पर आवेदन करें।',
      'नया उपयोगकर्ता होने पर प्रोफ़ाइल बनाएं या मौजूदा प्रोफ़ाइल से लॉगिन करें।',
      'ओडीओपी प्रशिक्षण एवं टूलकिट योजना चुनकर मांगी गई जानकारी और दस्तावेज़ जमा करें।'
    ]
  },
  'CREDIT-003': {
    official_portal: 'https://msme1connect.up.gov.in/scheme-list/financial-assistance-scheme-for-one-district-one-product-%28odop-margin-money-scheme%29',
    source_url: 'https://msme1connect.up.gov.in/scheme-list/financial-assistance-scheme-for-one-district-one-product-%28odop-margin-money-scheme%29',
    go_link: 'https://msme1connect.up.gov.in/scheme-list/financial-assistance-scheme-for-one-district-one-product-%28odop-margin-money-scheme%29',
    process_source: 'https://msme1connect.up.gov.in/scheme-list/financial-assistance-scheme-for-one-district-one-product-%28odop-margin-money-scheme%29',
    process_verification: 'official_current_scheme_page',
    process_verified_date: '2026-08-31'
  },
  'CREDIT-004': {
    official_portal: 'https://msme1connect.up.gov.in/scheme-list/pmegp%28prime-minister-employment-generation-programme%29',
    source_url: 'https://msme1connect.up.gov.in/scheme-list/pmegp%28prime-minister-employment-generation-programme%29',
    go_link: 'https://msme1connect.up.gov.in/scheme-list/pmegp%28prime-minister-employment-generation-programme%29',
    process_source: 'https://msme1connect.up.gov.in/scheme-list/pmegp%28prime-minister-employment-generation-programme%29',
    process_verification: 'official_current_scheme_page',
    process_verified_date: '2026-08-31'
  },
  'INFRA-003': {
    official_portal: 'https://msme1connect.up.gov.in/scheme-list/odop-common-facility-center-promotion',
    source_url: 'https://msme1connect.up.gov.in/scheme-list/odop-common-facility-center-promotion',
    go_link: 'https://msme1connect.up.gov.in/GovernmentScheme/GovernmentScheme638740901043892779.pdf',
    process_source: 'https://msme1connect.up.gov.in/scheme-list/odop-common-facility-center-promotion',
    process_verification: 'official_current_scheme_page',
    process_verified_date: '2026-08-31'
  },
  'MKT-003': {
    official_portal: 'https://msme1connect.up.gov.in/scheme-list/odop-marketing-development-assistance-%28mda%29-scheme',
    source_url: 'https://msme1connect.up.gov.in/scheme-list/odop-marketing-development-assistance-%28mda%29-scheme',
    go_link: 'https://msme1connect.up.gov.in/scheme-list/odop-marketing-development-assistance-%28mda%29-scheme',
    process_source: 'https://msme1connect.up.gov.in/scheme-list/odop-marketing-development-assistance-%28mda%29-scheme',
    process_verification: 'official_current_scheme_page',
    process_verified_date: '2026-08-31'
  },
  'CREDIT-005': {
    official_portal: 'https://financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy',
    source_url: 'https://financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy',
    go_link: 'https://financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy',
    process_source: 'https://financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy',
    process_verification: 'official_central_government_current_page',
    process_verified_date: '2026-08-31',
    loan_amount: '₹20 लाख तक',
    max_limit: '₹20 लाख तक',
    max_limit_value: 2000000,
    benefits: [
      'शिशु: ₹50,000 तक',
      'किशोर: ₹50,000 से अधिक और ₹5 लाख तक',
      'तरुण: ₹5 लाख से अधिक और ₹10 लाख तक',
      'तरुण प्लस: ₹10 लाख से अधिक और ₹20 लाख तक; पिछले तरुण ऋण को सफलतापूर्वक चुकाने वाले पात्र उद्यमियों के लिए (24.10.2024 से)',
      'जमानत (collateral) आवश्यक नहीं।'
    ],
    benefits_hi: [
      'शिशु: ₹50,000 तक',
      'किशोर: ₹50,000 से अधिक और ₹5 लाख तक',
      'तरुण: ₹5 लाख से अधिक और ₹10 लाख तक',
      'तरुण प्लस: ₹10 लाख से अधिक और ₹20 लाख तक; पिछले तरुण ऋण को सफलतापूर्वक चुकाने वाले पात्र उद्यमियों के लिए (24.10.2024 से)',
      'जमानत आवश्यक नहीं।'
    ],
    source_verification_note: 'Department of Financial Services, Ministry of Finance page checked on 2026-08-31; current PMMY categories and ₹20 lakh ceiling reflected.'
  },
  'TECH-002': {
    source_url: 'https://msme1connect.up.gov.in/scheme-list/uttar-pradesh-micro-and-small-industries-technical-upgradation-scheme',
    process_source: 'https://msme1connect.up.gov.in/scheme-list/uttar-pradesh-micro-and-small-industries-technical-upgradation-scheme',
    process_verification: 'official_current_scheme_page',
    process_verified_date: '2026-08-31'
  }
};

for (const [id, patch] of Object.entries(verified)) {
  const s = byId.get(id);
  if (!s) continue;
  Object.assign(s, patch);
  s.last_updated = '2026-08-31';
}

// Fill missing Hindi fields only where the meaning can be safely derived from the existing English field.
const genericHi = {
  'State (UP)': 'उत्तर प्रदेश राज्य',
  'State': 'राज्य',
  'Active': 'सक्रिय',
  'Government': 'सरकार',
  'Marketing': 'विपणन',
  'Training': 'प्रशिक्षण',
  'Technology Upgradation': 'प्रौद्योगिकी उन्नयन',
  'Financial Assistance': 'वित्तीय सहायता',
  'Capital Subsidy': 'पूंजी सब्सिडी',
  'Manufacturing': 'विनिर्माण',
  'Service': 'सेवा',
  'General': 'सामान्य',
  'Special': 'विशेष'
};
for (const s of schemes) {
  if (!s.category_hi && s.category && genericHi[s.category]) s.category_hi = genericHi[s.category];
  if (s.exclusions_hi == null && Array.isArray(s.exclusions) && s.exclusions.length === 0) s.exclusions_hi = 'वर्तमान रिकॉर्ड में कोई अलग बहिष्करण दर्ज नहीं है।';
  if (s.application_process_hi == null && Array.isArray(s.application_process) && s.application_process.length) {
    s.application_process_hi = s.application_process.map(x => String(x)
      .replace(/Applicants? applies directly/gi, 'आवेदक सीधे आवेदन करें')
      .replace(/Visit the Directorate of Industries UPMSME portal\.?/gi, 'उद्योग एवं उद्यम प्रोत्साहन निदेशालय (UPMSME) पोर्टल पर जाएँ।')
      .replace(/Applicant login to its profile\/ Creates profile if new user\.?/gi, 'आवेदक अपने प्रोफ़ाइल में लॉगिन करें या नए उपयोगकर्ता होने पर प्रोफ़ाइल बनाएं।')
      .replace(/Applicant selects respective scheme from beneficiary section and fills all the details\.?/gi, 'आवेदक संबंधित योजना का चयन कर आवश्यक विवरण भरें।')
      .replace(/Applicant selects respective scheme from schemes section and fills all the details\.?/gi, 'आवेदक संबंधित योजना का चयन कर आवश्यक विवरण भरें।')
      .replace(/Applicants applies directly from Directorate of Industries UPMSME portal/gi, 'आवेदक उद्योग एवं उद्यम प्रोत्साहन निदेशालय (UPMSME) पोर्टल से सीधे आवेदन करें')
      .replace(/Visit the official website/gi, 'आधिकारिक वेबसाइट पर जाएँ')
    );
  }
  if (!s.data_status) s.data_status = s.process_verification ? 'source_backed_partial' : 'legacy_record_requires_verification';
}

// Expand local district directory to the user's working division; mark newly added details as legacy/needs phone confirmation where no current official DIC directory page was found.
const districtMap = new Map(districtsDoc.districts.map(d => [d.id, d]));
const additions = [
  {
    id:'UP-GHA', name:'Ghazipur', name_hi:'गाज़ीपुर', state:'Uttar Pradesh', aliases:['ghazipur','gazipur'],
    dic:{office_name:'District Industries Centre, Ghazipur',address:'Ghazipur Ho, Ghazipur, Uttar Pradesh 233001',phone:'0548-2221210',email:null,gmaps_link:'https://www.google.com/maps/search/?api=1&query=District%20Industries%20Centre%20Ghazipur%2C%20Uttar%20Pradesh',data_status:'legacy_directory_plus_current_listing',verification_note:'Phone/address cross-checked against available current directory/listing evidence on 2026-08-31; confirm by phone before travel.'}
  },
  {
    id:'UP-CHA', name:'Chandauli', name_hi:'चंदौली', state:'Uttar Pradesh', aliases:['chandauli'],
    dic:{office_name:'District Industries Centre, Chandauli',address:'Gautam Nagar, Chandauli, Uttar Pradesh 232104',phone:'05412-262820',email:null,gmaps_link:'https://www.google.com/maps/search/?api=1&query=District%20Industries%20Centre%20Gautam%20Nagar%20Chandauli%2C%20Uttar%20Pradesh',data_status:'legacy_directory_plus_current_listing',verification_note:'Address supported by current public listing; phone comes from older DIC directory evidence. Confirm by phone before travel.'}
  }
];
for (const d of additions) districtMap.set(d.id,d);
for (const d of districtMap.values()) {
  if (d.dic && !d.dic.gmaps_link) d.dic.gmaps_link = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${d.dic.office_name || 'District Industries Centre'}, ${d.name}, Uttar Pradesh`);
  if (d.dic && !d.dic.data_status) d.dic.data_status = 'existing_record';
}
districtsDoc.districts = Array.from(districtMap.values());
writeJson(schemesPath, schemesDoc);
writeJson(districtsPath, districtsDoc);

const resources = {
  generated_on: '2026-08-31',
  purpose: 'Current official source registry for answer grounding. Direct GO/PDF links are stored only when an official PDF URL was verified; otherwise the official scheme page is used as document hub.',
  official_hubs: [
    {name:'UP ODOP Portal', url:'https://odopup.in/'},
    {name:'UP MSME 1-Connect', url:'https://msme1connect.up.gov.in/'},
    {name:'UPMSME Directorate Portal', url:'https://www.diupmsme.upsdc.gov.in/'},
    {name:'DFS PMMY', url:'https://financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy'}
  ],
  scheme_pages: Object.entries(verified).map(([id,p])=>({id,official_portal:p.official_portal||null,source_url:p.source_url||null,go_or_document_url:p.go_link||null,verified:'2026-08-31'}))
};
writeJson(path.join(root,'public','officialResources.json'), resources);
console.log(JSON.stringify({schemes:schemes.length,districts:districtsDoc.districts.length,verified:Object.keys(verified).length},null,2));
