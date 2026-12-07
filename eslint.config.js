const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  {
    ignores: [
      'android/**',
      'ios/**',
      'node_modules/**',
      'assets/**',
      'coverage/**',
      'artifacts/**',
      '.expo/**',
      '.tmp/**',
      'modules/**/android/build/**',
      'modules/**/android/.cxx/**',
      'modules/**/android/.gradle/**',
    ],
  },
  {
    files: ['src/**/domain/**/*.{ts,tsx}', 'src/**/application/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-native',
                'expo-*',
                '@/ui/**',
                '@/bootstrap/**',
                '@/infrastructure/**',
                '@/modules/*/infrastructure/**',
              ],
              message: 'Domain/application depend on ports, not React Native or infrastructure.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['expo-sqlite', '@/infrastructure/database/**'] },
      ],
    },
  },
  {
    files: [
      'scripts/**/*.js',
      'scripts/**/*.cjs',
      'tests/build/**/*.cjs',
      'plugins/**/*.js',
      '*.js',
    ],
    languageOptions: {
      globals: {
        module: 'readonly',
        require: 'readonly',
        __dirname: 'readonly',
        window: 'readonly',
        XLSX: 'readonly',
      },
    },
  },
]);
