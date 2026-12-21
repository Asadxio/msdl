module.exports = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.(ts|tsx|js|jsx)$': 'babel-jest',
  },
  testMatch: ['**/?(*.)+(test).[tj]s?(x)'],
  moduleNameMapper: {
    '\\.(jpg|jpeg|png|gif|webp|svg|ttf|otf|mp3|wav)$': '<rootDir>/test/assetMock.js',
    '^@/(.*)$': '<rootDir>/$1',
    '^react-native$': '<rootDir>/test/reactNativeMock.js',
    '^expo/virtual/env$': '<rootDir>/test/expoVirtualEnv.js',
    '^expo-updates$': '<rootDir>/test/expoUpdatesMock.js',
    '^@expo-google-fonts/.*$': '<rootDir>/test/expoGoogleFontsMock.js',
  },
};
