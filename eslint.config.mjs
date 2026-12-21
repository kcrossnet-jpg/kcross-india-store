import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'dev-dist/**/*',
      'node_modules/**/*',
      'public/assets/aistudio/**/*',
      '.playwright-cli/**/*',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
