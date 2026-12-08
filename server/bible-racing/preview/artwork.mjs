// Build and HTTP serving share this exact list. Never publish the repo's whole
// public tree or enumerate arbitrary files from the standalone asset folders.
const riders = ['david', 'esther', 'joseph', 'ruth', 'moses', 'deborah', 'john', 'mary']

export const PREVIEW_ARTWORK = Object.freeze([
  ...riders.map(name => `avatars/bible-v1/${name}.webp`),
  'avatars/bible-scenes-v1/thumbs/ararat.webp',
  ...['ararat', 'sinai', 'red-sea', 'galilee'].map(name => `racing/v1/maps/${name}.webp`),
  ...['sled', 'boost', 'rock', 'crate'].map(name => `racing/v1/sprites/${name}.webp`),
  ...riders.map(name => `racing/v1/riders/${name}.webp`),
])
