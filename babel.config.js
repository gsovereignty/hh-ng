// babel.config.js — MUST add inline-import for .sql or Drizzle migrations fail at runtime (Pitfall 3)
module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
      'nativewind/babel',
    ],
    plugins: [
      // Required: bundle Drizzle migration .sql files as strings in Metro (Pitfall 3)
      ['inline-import', { extensions: ['.sql'] }],
    ],
  };
};
