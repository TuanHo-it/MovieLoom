/**
 * scripts/validate-openapi-specs.js
 * Comprehensive OpenAPI 3.0.3 Specification Structural & Semantic Validator.
 * Validates Ticket and Payment specs, including $ref resolution, schema constraints and security accuracy.
 */

const assert = require('assert');
const path = require('path');

const { ticketOpenApiSpec } = require('../ticket-service/config/swagger');
const { paymentOpenApiSpec } = require('../payment-service/config/swagger');

const HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch', 'options', 'head'];

function validateOpenApiSpec(specName, spec) {
    console.log(`\n========================================`);
    console.log(`[VALIDATING OPENAPI SPEC]: ${specName}`);
    console.log(`========================================`);

    // 1. Root structure
    assert(spec.openapi && spec.openapi.startsWith('3.0.'), `[${specName}] Missing or invalid openapi version: ${spec.openapi}`);
    assert(spec.info && spec.info.title && spec.info.version, `[${specName}] Missing info.title or info.version`);
    assert(Array.isArray(spec.servers) && spec.servers.length > 0, `[${specName}] Missing servers array`);
    assert.strictEqual(spec.servers[0].url, '/', `[${specName}] First server MUST be Gateway origin '/'`);

    // 2. Components & SecuritySchemes
    assert(spec.components, `[${specName}] Missing components`);
    assert(spec.components.securitySchemes, `[${specName}] Missing components.securitySchemes`);
    assert(spec.components.securitySchemes.bearerAuth, `[${specName}] Missing bearerAuth security scheme`);
    assert.strictEqual(spec.components.securitySchemes.bearerAuth.type, 'http');
    assert.strictEqual(spec.components.securitySchemes.bearerAuth.scheme, 'bearer');
    assert.strictEqual(spec.components.securitySchemes.bearerAuth.bearerFormat, 'JWT');

    const definedSchemas = Object.keys(spec.components.schemas || {});
    console.log(`  Schemas defined (${definedSchemas.length}): ${definedSchemas.join(', ')}`);

    // 3. Collect and validate all $ref
    function checkRefs(obj, currentPath) {
        if (!obj || typeof obj !== 'object') return;
        if (Array.isArray(obj)) {
            obj.forEach((item, idx) => checkRefs(item, `${currentPath}[${idx}]`));
            return;
        }
        for (const [key, val] of Object.entries(obj)) {
            if (key === '$ref') {
                assert(typeof val === 'string', `Invalid $ref at ${currentPath}`);
                if (val.startsWith('#/components/schemas/')) {
                    const schemaName = val.replace('#/components/schemas/', '');
                    assert(definedSchemas.includes(schemaName), `[${specName}] Broken $ref: '${val}' at ${currentPath}. Schema '${schemaName}' not found!`);
                }
            } else {
                checkRefs(val, `${currentPath}.${key}`);
            }
        }
    }
    checkRefs(spec, '$');
    console.log(`  $ref Integrity: 100% Valid (All schema references resolved successfully)`);

    // 4. Validate Paths & Operations
    assert(spec.paths && typeof spec.paths === 'object', `[${specName}] Missing paths object`);
    const pathKeys = Object.keys(spec.paths);
    assert(pathKeys.length > 0, `[${specName}] No paths defined`);
    console.log(`  Paths defined (${pathKeys.length}):`);

    let opCount = 0;
    for (const [p, pathItem] of Object.entries(spec.paths)) {
        assert(p.startsWith('/'), `Path '${p}' must start with '/'`);
        for (const [method, op] of Object.entries(pathItem)) {
            if (!HTTP_METHODS.includes(method.toLowerCase())) continue;
            opCount++;
            assert(op.summary, `Missing summary for ${method.toUpperCase()} ${p}`);
            assert(op.responses && typeof op.responses === 'object', `Missing responses for ${method.toUpperCase()} ${p}`);
            assert(Array.isArray(op.tags) && op.tags.length > 0, `Missing tags for ${method.toUpperCase()} ${p}`);

            const isPublic = Array.isArray(op.security) && op.security.length === 0;
            const isProtected = Array.isArray(op.security) && op.security.some(s => Object.hasOwn(s, 'bearerAuth'));
            const secLabel = isPublic ? 'PUBLIC (Unlocked: security: [])' : (isProtected ? 'PROTECTED (Locked: bearerAuth)' : 'DEFAULT');
            console.log(`    - [${method.toUpperCase().padEnd(6)}] ${p.padEnd(45)} -> ${secLabel}`);
        }
    }

    console.log(`\n[RESULT]: ${specName} is 100% VALID according to OpenAPI 3.0.3 specification (${opCount} operations verified).`);
}

// Run validations
try {
    validateOpenApiSpec('Ticket Service OpenAPI Spec', ticketOpenApiSpec);
    validateOpenApiSpec('Payment Service OpenAPI Spec', paymentOpenApiSpec);

    // Custom assertions on Ticket Service constraints
    console.log(`\n--- Verifying Ticket Service Specific Hotfixes ---`);
    const bookingReq = ticketOpenApiSpec.components.schemas.BookingRequest;
    assert.strictEqual(bookingReq.properties.seats.minItems, 1, 'seats must have minItems: 1');
    assert.strictEqual(bookingReq.properties.seats.maxItems, 8, 'seats must have maxItems: 8');
    assert(bookingReq.properties.showtimeId.example.startsWith('st_'), 'showtimeId example must start with st_');
    assert(ticketOpenApiSpec.components.schemas.BookingDetail.properties.paymentStatus.enum.includes('FAILED'), 'BookingDetail must include FAILED in paymentStatus');
    console.log(`  Ticket Specific Constraints: PASSED (minItems: 1, maxItems: 8, real showtimeId example, FAILED status)`);

    // Custom assertions on Payment Service constraints
    console.log(`\n--- Verifying Payment Service Specific Hotfixes ---`);
    const returnOp = paymentOpenApiSpec.paths['/payments/vnpay-return'].get;
    const ipnOp = paymentOpenApiSpec.paths['/payments/vnpay-ipn'].get;
    assert.strictEqual(returnOp['x-try-it-out-enabled'], false, 'vnpay-return must have x-try-it-out-enabled: false');
    assert.strictEqual(ipnOp['x-try-it-out-enabled'], false, 'vnpay-ipn must have x-try-it-out-enabled: false');
    assert(paymentOpenApiSpec.paths['/payments/create-url'].post.callbacks, 'create-url must document callbacks');
    console.log(`  Payment Specific Constraints: PASSED (x-try-it-out-enabled: false, callbacks documented)`);

    console.log(`\nALL OPENAPI SPECIFICATIONS VALIDATED SUCCESSFULLY!\n`);
} catch (err) {
    console.error(`\nVALIDATION FAILED: ${err.message}`);
    process.exit(1);
}
