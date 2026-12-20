module.exports = {
  root: true,
  env: { es6: true, node: true },
  extends: [
    'eslint:recommended',
    'plugin:import/errors',
    'plugin:import/warnings',
    'plugin:import/typescript',
    'plugin:@typescript-eslint/recommended',
  ],
  parser: '@typescript-eslint/parser',
  parserOptions: { project: ['tsconfig.json'], sourceType: 'module', tsconfigRootDir: __dirname },
  ignorePatterns: ['/lib/**/*', '.eslintrc.js'],
  plugins: ['@typescript-eslint', 'import'],
  rules: {
    'quotes': ['error', 'double'],
    'import/no-unresolved': 0,
    '@typescript-eslint/no-explicit-any': 'warn',
  },
  overrides: [
    {
      files: ['tests/**/*.js'],
      parser: 'espree',
      parserOptions: { ecmaVersion: 2022, sourceType: 'script', project: null },
      env: { node: true, es2022: true, mocha: true },
      rules: {
        '@typescript-eslint/no-var-requires': 'off',
        '@typescript-eslint/no-unused-vars': 'warn',
        'quotes': 'warn',
        'no-useless-escape': 'warn',
        'no-empty': 'warn',
      },
    },
    {
      files: ['scripts/**/*.js'],
      parser: 'espree',
      parserOptions: { ecmaVersion: 2022, sourceType: 'script', project: null },
      env: { node: true, es2022: true },
      rules: {
        '@typescript-eslint/no-var-requires': 'off',
        '@typescript-eslint/no-unused-vars': 'warn',
        'quotes': 'warn',
        'no-useless-escape': 'warn',
        'no-empty': 'warn',
      },
    },
  ],
};
