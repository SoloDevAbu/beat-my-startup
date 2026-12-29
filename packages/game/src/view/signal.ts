/**
 * Danger, warnings and the player always have the same colors, so every game can be read the same
 * way. Without the game engine, so that the merge game can use it.
 */
export const SIGNAL = {
  danger: 0xff4d5e,
  dangerCore: 0xfff3e2,
  warning: 0xffd23f,
  player: 0x74f2c6,
  playerDim: 0x2f7d68,
  text: 0xfff3e2,
} as const;
