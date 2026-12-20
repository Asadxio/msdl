// Stub @expo-google-fonts/* ESM modules in Node Jest environment.
module.exports = new Proxy(
  { __esModule: true },
  {
    get(target, prop) {
      if (prop in target) return target[prop];
      return 1;
    },
  },
);
