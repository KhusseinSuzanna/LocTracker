const path = require('path');
// const nodeExternals = require('webpack-node-externals');
const { CleanWebpackPlugin } = require('clean-webpack-plugin');
// const CopyPlugin = require('copy-webpack-plugin');
// const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer');
// const HtmlWebPackPlugin = require('html-webpack-plugin');
module.exports = {
    entry: {
        server: ['babel-polyfill', './loctracker.js']
    },
    output: {
        path: path.join(__dirname, 'dist'),
        publicPath: '/',
        filename: 'loctracker.js'
    },
    target: 'node',
    node: {
    // Need this when working with express, otherwise the build fails
        __dirname: false, // if you don't put this is, __dirname
        __filename: false // and __filename return blank or /
    },
    // externals: [nodeExternals()], // Need this to avoid error when working with Express
    module: {
        rules:
            [
                {
                // Transpiles ES6-8 into ES5
                    test: /\.js$/,
                    exclude: /node_modules/,
                    use: [{
                        loader: 'babel-loader'
                    }, 
                     'eslint-loader'
                    ]
                },
                ,
                    { test: /\.ts$/, loader: "ts-loader" },
                { 
                    test: /\.node$/, 
                    use: "node-loader"
                }
            // {
            //     // Loads the javacript into html template provided.
            //     // Entry point is set below in HtmlWebPackPlugin in Plugins
            //     test: /\.html$/,
            //     use: [{ loader: 'html-loader' }]
            // }
            ]
    },
    plugins: [
    //     new HtmlWebPackPlugin({
    //         template: './index.html',
    //         filename: './index.html',
    //         excludeChunks: ['server']
    //     })
        new CleanWebpackPlugin() //,
        // new CopyPlugin({
        //     patterns: [
        //         // { from: 'views', to: 'views' },
        //         { from: 'package.json', to: 'package.json' }
        //     ]
        // }) // ,
        // new BundleAnalyzerPlugin()
    ]
};
