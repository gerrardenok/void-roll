# Prototypes

Ideas are tried here, in a browser, before they move to the app.

```sh
npm run prototype -- decorations              # builds build/decorations.html and opens it
npm run prototype -- decorations --no-open
```

The first start downloads Emscripten into `prototypes/.emsdk` (about 1.6 GB, not in git).

| Folder        | What it shows                                                                |
| ------------- | ---------------------------------------------------------------------------- |
| `engine`      | The renderer of the game, compiled from `packages/game-native` for a browser |
| `decorations` | Scenery of all locations, the New Year look, the toy ball and the greeting   |

A new prototype is a folder with `index.html` and `main.ts`. The page has `<!-- script -->` where
the code goes, and draws with `Engine` from `engine/engine.ts`. The picture itself is changed in
`packages/game-native/cpp/gpu`, so it goes to the app without another version. After a change of
`scene.glsl` run `npm run shaders --workspace @void-roll/game-native` first.

The address may name a view to start from: `decorations.html#city`, `#forest-usual`, `#all`,
`#home`, `#greeting`, or a border of two locations: `#shore`, `#river`, `#edge`, `#brink`, `#falls`.
