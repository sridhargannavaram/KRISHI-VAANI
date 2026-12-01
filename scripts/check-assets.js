const fs = require('fs');
const path = require('path');

const FRONTEND_DIR = path.resolve(__dirname, '../frontend');

// Helper to check case-sensitive existence on Windows
function existsWithExactCase(fullPath) {
    if (!fs.existsSync(fullPath)) return false;

    // Traverse from root to verify exact casing of each segment
    const normalized = path.normalize(fullPath);
    const root = path.parse(normalized).root;
    let current = root;
    const segments = normalized.slice(root.length).split(path.sep).filter(Boolean);

    for (const segment of segments) {
        try {
            const entries = fs.readdirSync(current);
            const match = entries.find(e => e === segment);
            if (!match) {
                // If it doesn't match exact case
                return false;
            }
            current = path.join(current, match);
        } catch (e) {
            return false;
        }
    }
    return true;
}

// Collect files in frontend/
function getFiles(dir, extensions) {
    let results = [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results = results.concat(getFiles(full, extensions));
        } else if (entry.isFile()) {
            const ext = path.extname(entry.name).toLowerCase();
            if (extensions.includes(ext) || entry.name.endsWith('.webmanifest')) {
                results.push(full);
            }
        }
    }
    return results;
}

const files = getFiles(FRONTEND_DIR, ['.html', '.js', '.css', '.json']);
console.log(`Scanning ${files.length} files in frontend/ for asset references...`);

const missing = [];
const checkedRefs = new Set();
let totalFound = 0;

// Patterns to search
const htmlAttrRegex = /(?:src|href)=["']([^"']+)["']/g;
const cssUrlRegex = /url\(["']?([^"')]+)["']?\)/g;
const jsStringRegex = /["'](\/?assets\/[^"'\s<>*?]+|(?:\.?\/)?(?:icon-\d+\.png|apple-touch-icon\.png|favicon\.ico)[^"'\s<>*?]*)["']/g;

for (const filePath of files) {
    const relFile = path.relative(FRONTEND_DIR, filePath).replace(/\\/g, '/');
    // Skip checking mapping files or test artifacts if any
    const content = fs.readFileSync(filePath, 'utf8');

    const potentialPaths = new Set();

    // 1. HTML attributes
    let match;
    while ((match = htmlAttrRegex.exec(content)) !== null) {
        potentialPaths.add(match[1]);
    }

    // 2. CSS url()
    while ((match = cssUrlRegex.exec(content)) !== null) {
        potentialPaths.add(match[1]);
    }

    // 3. JS strings / JSON references
    while ((match = jsStringRegex.exec(content)) !== null) {
        potentialPaths.add(match[1]);
    }

    // Filter and check
    for (let ref of potentialPaths) {
        // Strip query strings or hashes
        ref = ref.split('?')[0].split('#')[0].trim();

        // Skip empty or remote/protocol
        if (!ref || ref.startsWith('http:') || ref.startsWith('https:') || ref.startsWith('//') || 
            ref.startsWith('data:') || ref.startsWith('blob:') || ref.startsWith('mailto:') || 
            ref.startsWith('tel:') || ref.startsWith('javascript:') || ref.startsWith('#')) {
            continue;
        }

        // Skip non-asset references (like html page links or api endpoints)
        if (ref.endsWith('.html') || ref.startsWith('/api') || ref.startsWith('api/') || 
            ref === '/' || ref === '.' || ref === '..' || ref.includes('${')) {
            continue;
        }

        // Only check assets, images, icons, sounds, styles, scripts
        const isAsset = ref.includes('assets/') || 
                        ref.endsWith('.png') || ref.endsWith('.jpg') || ref.endsWith('.jpeg') || 
                        ref.endsWith('.webp') || ref.endsWith('.svg') || ref.endsWith('.gif') || 
                        ref.endsWith('.ico') || ref.endsWith('.mp3') || ref.endsWith('.wav') || 
                        ref.endsWith('.css') || (ref.endsWith('.js') && (ref.includes('assets/') || ref.startsWith('/')));

        if (!isAsset) continue;

        totalFound++;
        const checkKey = `${relFile} -> ${ref}`;
        if (checkedRefs.has(checkKey)) continue;
        checkedRefs.add(checkKey);

        // Resolve path on disk
        let resolvedPath;
        if (ref.startsWith('/')) {
            resolvedPath = path.join(FRONTEND_DIR, ref.slice(1));
        } else {
            // relative to file or frontend
            const relToFile = path.resolve(path.dirname(filePath), ref);
            if (fs.existsSync(relToFile)) {
                resolvedPath = relToFile;
            } else {
                resolvedPath = path.resolve(FRONTEND_DIR, ref);
            }
        }

        if (!existsWithExactCase(resolvedPath)) {
            missing.push({
                file: relFile,
                reference: ref,
                resolvedPath: path.relative(FRONTEND_DIR, resolvedPath).replace(/\\/g, '/')
            });
        }
    }
}

console.log(`Total unique asset references checked: ${checkedRefs.size}`);

if (missing.length > 0) {
    console.error(`\nFAILED: Found ${missing.length} missing or case-mismatched asset references:`);
    for (const m of missing) {
        console.error(`  [${m.file}] references "${m.reference}" -> target missing or case mismatch: "${m.resolvedPath}"`);
    }
    process.exit(1);
} else {
    console.log(`\nSUCCESS: 0 missing or case-mismatched assets found across all frontend files.`);
    process.exit(0);
}
