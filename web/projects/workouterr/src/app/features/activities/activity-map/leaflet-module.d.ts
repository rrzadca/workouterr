// Leaflet's ES module, which its package.json doesn't name and @types/leaflet doesn't know: `import 'leaflet'` takes the
// CommonJS file, which Angular's build warns about.
declare module 'leaflet/dist/leaflet-src.esm.js' {
  export * from 'leaflet';
}
