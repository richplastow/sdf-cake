# SDF Cake

Rendering cake with signed distance functions

- version: 0.0.1
- license: MIT
- author: Rich Plastow
- repository: <https://github.com/richplastow/sdf-cake>
- homepage: <https://richplastow.com/sdf-cake/>

## Usage

To run `index.html` locally, you'll need to use a web server:

```bash
open http://localhost:2222
npx serve app -p 2222
```

Use `ctrl+c` to stop the server.

## Download the cake

Help, opened by the Menu button or `h`, holds **Download 3D model**, which
saves the cake on the page as it stands, such as `sdf-cake-4.glb`: a
[glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) binary
file, with its colours in its vertices, that Blender and other 3D tools open.
It needs a browser with WebGPU.

## Build

`app/` is the source site, which runs unbuilt as above. `docs/` is the built
site that GitHub Pages publishes: Rollup and Terser bundle `app/src/` into
`docs/main.js` and `docs/shaders.js`, and the build copies the rest of the
site beside them. Never edit `docs/` by hand. To rebuild it, from the repo
root:

```bash
npm install
npm run build
open http://localhost:2223
npx serve docs -p 2223
```

[ADR 003](adr/003-rollup-build.md) records why.
