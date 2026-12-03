// Expo Router 57's query-string 7 expects require() to return the function.
// Forward to the patched ESM package without modifying its decoding behavior.
module.exports = require('patched-decode-uri-component').default;
