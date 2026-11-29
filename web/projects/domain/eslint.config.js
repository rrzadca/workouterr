// @ts-check
const { defineConfig } = require('eslint/config');
const rootConfig = require('../../eslint.config.js');

// Plain TypeScript, no components or directives, so no selector prefix.
module.exports = defineConfig([...rootConfig]);
