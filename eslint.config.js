import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

// ESLint düz yapılandırması: JS önerilenleri, typescript-eslint önerilenleri, React Hooks kuralları.
// scripts/ altındaki komut satırı betikleri Node ortamında çalışır.
export default tseslint.config(
  { ignores: ['dist', 'android', 'node_modules'] },
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended, reactHooks.configs.flat.recommended],
    languageOptions: {
      ecmaVersion: 2023,
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: ['scripts/**/*.{ts,mjs}'],
    languageOptions: {
      globals: globals.node,
    },
  },
);
