Synchronous modules from [pngjs 7.0.0](https://www.npmjs.com/package/pngjs/v/7.0.0), distributed under the enclosed MIT license. The upstream npm tarball has integrity value `sha512-LKWqWJRhstyYo9pGvgor/ivk2w94eSjE3RGVuzLGlr3NmD8bf7RcYGze1mNdEHRP6TRP6rMuDHk5t44hnTRyow==`.

Only the synchronous reader/writer and their dependencies are included. In parser-sync.js SpriteProof uses the bounded Node.js inflateSync for both interlaced and ordinary images and checks ordinary scanline lengths. The CLI validates dimensions before decoding.
