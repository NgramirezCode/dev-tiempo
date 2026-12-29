export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      ['feat', 'fix', 'docs', 'chore', 'test', 'refactor', 'ci', 'perf', 'style', 'revert'],
    ],
    'subject-case': [0],
  },
};
