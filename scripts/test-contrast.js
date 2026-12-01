function getLuminance(hex) {
    const rgb = hex.replace('#', '').match(/.{2}/g).map(x => parseInt(x, 16) / 255);
    const [r, g, b] = rgb.map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getContrast(hex1, hex2) {
    const l1 = getLuminance(hex1);
    const l2 = getLuminance(hex2);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return ((lighter + 0.05) / (darker + 0.05)).toFixed(2);
}

const candidates = [
    { name: 'hsl(142, 45%, 19%)', bg: '#1b4629' },
    { name: 'hsl(142, 40%, 21%)', bg: '#204b2f' },
    { name: 'hsl(142, 38%, 22%)', bg: '#224f32' },
    { name: 'hsl(142, 35%, 20%)', bg: '#214730' },
    { name: 'hsl(145, 42%, 20%)', bg: '#1d492e' },
    { name: 'hsl(140, 48%, 18%)', bg: '#184426' }
];

const textColors = [
    { name: 'White Text (--kv-footer-text)', color: '#ffffff' },
    { name: 'Subtle Text (--kv-footer-subtle)', color: '#e2e8f0' },
    { name: 'Muted Text (--kv-footer-muted)', color: '#cbd5e1' },
    { name: 'Muted Text alt', color: '#bbf7d0' },
    { name: 'Hover Green (--kv-footer-hover)', color: '#4ade80' },
    { name: 'Accent Light Green', color: '#86efac' }
];

candidates.forEach(c => {
    console.log(`\n=== Testing BG: ${c.name} (${c.bg}) ===`);
    textColors.forEach(t => {
        const ratio = getContrast(c.bg, t.color);
        console.log(`  ${t.name} (${t.color}): ${ratio}:1  [${parseFloat(ratio) >= 4.5 ? 'PASS >= 4.5:1' : 'FAIL'}]`);
    });
});
