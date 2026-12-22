module.exports = {
  presets: ['module:@react-native/babel-preset'],
  // zod is published with `export * as`, which the preset does not know.
  plugins: ['@babel/plugin-transform-export-namespace-from'],
};
