// Expo Router 57's query-string 7 expects require() to return the function.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- The compatibility entry point must synchronously return the function.
module.exports = require('patched-decode-uri-component').default;
