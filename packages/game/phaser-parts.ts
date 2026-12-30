import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

const root = dirname(createRequire(import.meta.url).resolve('phaser/package.json'));

/** What the fight uses. Phaser names and finds the others by itself, so a missing one fails at once. */
const PARTS = {
  AUTO: "require('./const').AUTO",
  Game: "require('./core/Game')",
  Scene: "require('./scene/Scene')",
  TintModes: "require('./renderer/TintModes')",
  Core: "{ Events: require('./core/events') }",
  Scale: "require('./scale')",
  Textures: "require('./textures')",
  Renderer: "{ WebGL: { WebGLRenderer: require('./renderer/webgl/WebGLRenderer') } }",
  GameObjects: "{ RetroFont: require('./gameobjects/bitmaptext/RetroFont') }",
};
/** These add themselves to `scene.add`, `scene.make`, `scene.tweens` and so on. */
const REGISTERED = [
  'polyfills/requestVideoFrame',
  'events/EventEmitter',
  'cameras/2d/CameraManager',
  'gameobjects/DisplayList',
  'gameobjects/UpdateList',
  'gameobjects/GameObjectCreator',
  'gameobjects/GameObjectFactory',
  'gameobjects/graphics/GraphicsFactory',
  'gameobjects/graphics/GraphicsCreator',
  'gameobjects/image/ImageFactory',
  'gameobjects/particles/ParticleEmitterFactory',
  'gameobjects/shape/rectangle/RectangleFactory',
  'gameobjects/bitmaptext/static/BitmapTextFactory',
  'gameobjects/text/TextFactory',
  'scene/ScenePlugin',
  'time/Clock',
  'data/DataManagerPlugin',
  'tweens/TweenManager',
];

/** Phaser's own build sets these. */
const SWITCHES: Record<string, boolean> = {
  CANVAS_RENDERER: true,
  WEBGL_RENDERER: true,
  WEBGL_DEBUG: false,
  FEATURE_SOUND: false,
  PLUGIN_CAMERA3D: false,
  PLUGIN_FBINSTANT: false,
};

/**
 * Builds only the parts of Phaser that the fight uses, from its own source files. The ready-made file
 * holds everything, such as physics, maps and 3D, and players would wait for all of it.
 */
export function phaserParts(): Plugin {
  const entry = join(root, 'src/bms-parts.cjs');
  return {
    name: 'phaser-parts',
    apply: 'build',
    enforce: 'pre',
    resolveId: (id) => (id === 'phaser' ? entry : null),
    load(id) {
      if (id !== entry) return null;
      const parts = Object.entries(PARTS).map(([name, code]) => `exports.${name} = ${code};`);
      return [...REGISTERED.map((file) => `require('./${file}');`), ...parts].join('\n');
    },
    transform(code, id) {
      if (!id.startsWith(join(root, 'src')) || !code.includes('typeof ')) return null;
      const next = code.replace(/typeof ([A-Z][A-Z0-9_]{4,})\b/g, (all, name) =>
        name in SWITCHES ? String(SWITCHES[name]) : all,
      );
      return next === code ? null : { code: next, map: null };
    },
  };
}
