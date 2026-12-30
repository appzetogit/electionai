const path = require('path')
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')

// ../shared wahi code hai jo backend chalata hai: sawal samajhna aur jawab banana
module.exports = mergeConfig(getDefaultConfig(__dirname), {
  watchFolders: [path.resolve(__dirname, '../shared')],
  resolver: {
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
    blockList: [/[\\/]android[\\/](build|app[\\/]build|\.gradle|\.cxx)[\\/].*/, /node_modules[\\/].*[\\/](android|ios|cpp)[\\/].*/, /\.test\.ts$/],
  },
})
