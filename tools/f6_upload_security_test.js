const assert = require('assert');
const fs = require('fs');
const path = require('path');
const server = fs.readFileSync(path.join(__dirname, '..', 'server-improved.js'), 'utf8');

assert.ok(server.includes("const ALLOWED_IMAGE_MIME_TYPES = new Set("));
for (const mime of ['image/jpeg', 'image/png', 'image/gif', 'image/webp']) {
  assert.ok(server.includes(`'${mime}'`), `missing ${mime} allowlist`);
}
assert.ok(server.includes('isSupportedImageBuffer'), 'magic-byte validator missing');
assert.ok(server.includes('files: 1'), 'single-file limit missing');
assert.ok(server.includes('uploadImageMiddleware'), 'multer error wrapper missing');

const routePos = server.indexOf("app.post('/api/admin/scheme/:id/field/:fieldName/upload'");
const authPos = server.indexOf('requireAdminApiMiddleware,', routePos);
const uploadPos = server.indexOf('uploadImageMiddleware,', routePos);
assert.ok(routePos >= 0 && authPos > routePos && authPos < uploadPos, 'admin auth must run before upload parsing');

const handlerPos = server.indexOf('if (!isSupportedImageBuffer(fileBuffer, mimeType))', routePos);
assert.ok(handlerPos > uploadPos, 'magic-byte validation must happen after parsed file but before persistence');

console.log('✅ F6 upload security contract: PASS');
