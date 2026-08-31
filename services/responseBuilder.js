// services/responseBuilder.js

function buildResponse({ component, type, title, subtitle, data, headers, rows, notes, metadata }) {
    return {
        component: component || 'PlainText',
        type: type || 'text',
        title: title || null,
        subtitle: subtitle || null,
        data: data || null,
        headers: headers || [],
        rows: rows || [],
        notes: notes || [],
        metadata: metadata || {}
    };
}

function buildFundingTable(schemeName, componentName, category, amountInCrores, tiers, selectedTier) {
    const rows = [];
    
    // 🔥 Fix: Agar percentages decimal hain (0.7) toh 100 se multiply karein
    const goiPct = selectedTier.goi !== undefined && selectedTier.goi < 1 ? selectedTier.goi * 100 : selectedTier.goi;
    const statePct = selectedTier.state !== undefined && selectedTier.state < 1 ? selectedTier.state * 100 : selectedTier.state;
    const spvPct = selectedTier.spv !== undefined && selectedTier.spv < 1 ? selectedTier.spv * 100 : selectedTier.spv;
    
    const contributors = [
        { label: 'Government of India', key: 'goi', percentage: goiPct || 0 },
        { label: 'State Government', key: 'state', percentage: statePct || 0 },
        { label: 'SPV Contribution', key: 'spv', percentage: spvPct || 0 }
    ];
    
    for (const c of contributors) {
        if (c.percentage > 0) {
            const amount = (amountInCrores * c.percentage / 100).toFixed(2);
            rows.push({
                contributor: c.label,
                percentage: c.percentage + '%',
                amount: `₹${amount} करोड़`
            });
        }
    } 

    return buildResponse({
        component: 'FundingTable',
        type: 'funding_calculation',
        title: `${schemeName} – ${componentName} के लिए funding pattern`,
        subtitle: `📌 ${category} category ${selectedTier.note ? '(' + selectedTier.note + ')' : ''}`,
        headers: ['Contributor', 'Percentage', 'Amount'],
        rows: rows,
        notes: [`⚠️ यह अनुमानित है, DPR/guidelines के अनुसार बदल सकता है।`],
        metadata: { schemeName, amountInCrores, category }
    });
}

module.exports = { buildResponse, buildFundingTable };