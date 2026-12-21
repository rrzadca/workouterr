// @ts-check
const { defineConfig } = require('eslint/config');
const rootConfig = require('../../eslint.config.js');

module.exports = defineConfig([
  ...rootConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': ['error', { type: 'attribute', prefix: 'app', style: 'camelCase' }],
      '@angular-eslint/component-selector': ['error', { type: 'element', prefix: 'app', style: 'kebab-case' }],
    },
  },
  {
    // A component's template lives in its sibling .html file; test host components in specs may stay inline.
    files: ['**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      '@angular-eslint/component-max-inline-declarations': ['error', { template: 0 }],
    },
  },
  {
    files: ['src/app/**/*.html'],
    // Inline templates of test host components (linted as virtual files under their spec) may hold plain text.
    ignores: ['**/*.spec.ts/**'],
    rules: {
      // UI text goes through Transloco: a template holds no literal text, in its content or in an attribute. The
      // attributes below carry settings, not text; add one here when a component takes a new such input.
      '@angular-eslint/template/i18n': [
        'error',
        {
          checkId: false,
          checkText: true,
          checkAttributes: true,
          ignoreAttributes: [
            'aria-labelledby',
            'aria-live',
            'ariaCurrentWhenActive',
            'ariaDescribedby',
            'ariaLabelledby',
            'content',
            'data-testid',
            'icon',
            'iconEnd',
            'inputMode',
            'inputmode',
            'limits',
            'orientation',
            'radTooltipPosition',
            'rel',
            'scope',
            'size',
            'variant',
          ],
        },
      ],
      // Colours come from the design tokens through Tailwind classes, never a style attribute.
      '@angular-eslint/template/no-inline-styles': ['error', { allowBindToStyle: true }],
    },
  },
]);
