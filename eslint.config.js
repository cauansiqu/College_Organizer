// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Generated files: the web build and Expo's own types/cache
    ignores: ['dist/*', '.expo/*'],
  },
]);
