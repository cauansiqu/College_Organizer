// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Generated files: the web build and Expo's own types/cache. Edge Function
    // entry files run on Deno, whose imports these rules can't resolve.
    ignores: ['dist/*', '.expo/*', 'supabase/functions/*/index.ts'],
  },
]);
