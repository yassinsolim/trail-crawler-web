import type { CourseId } from '../terrains/course';

export interface Theme {
  /** Direction towards the sun. */
  sun: [number, number, number];
  sunColor: number; sunPower: number;
  skyTop: number; skyLow: number; haze: number;
  skyLight: number; groundLight: number; fill: number;
  fogNear: number; fogFar: number;
  /** Flat ground, steep faces, and trail. */
  flat: number; steep: number; track: number; rock: number;
  /** Strength of the horizontal rock layers and of the wind ripples. */
  layers: number; ripples: number;
  dust: number;
  exposure: number;
  clouds: number;
}

export const THEMES: Record<CourseId, Theme> = {
  canyon: {
    sun: [-0.62, 0.5, 0.6], sunColor: 0xffd2a0, sunPower: 4.1,
    skyTop: 0x2f6aa8, skyLow: 0xd9c3ad, haze: 0xdcb394,
    skyLight: 0xb6cdea, groundLight: 0xa4583a, fill: 1.05, fogNear: 90, fogFar: 780,
    flat: 0xb9683f, steep: 0xa04a2c, track: 0xc98a5f, rock: 0xa9573a, layers: 1, ripples: 0,
    dust: 0xc98660, exposure: 0.92, clouds: 0.5,
  },
  dunes: {
    sun: [0.72, 0.36, 0.42], sunColor: 0xffd699, sunPower: 4.3,
    skyTop: 0x3c7fb8, skyLow: 0xf0d6ae, haze: 0xecc798,
    skyLight: 0xbdd6ee, groundLight: 0xc08a4a, fill: 0.95, fogNear: 130, fogFar: 1100,
    flat: 0xd9a660, steep: 0xcf9650, track: 0xc48f4f, rock: 0x94704e, layers: 0, ripples: 1,
    dust: 0xe0b878, exposure: 0.88, clouds: 0.15,
  },
  proving: {
    sun: [0.5, 0.62, 0.55], sunColor: 0xfff0d8, sunPower: 3.5,
    skyTop: 0x3d78b0, skyLow: 0xc9d8dd, haze: 0xb9cbd0,
    skyLight: 0xcfe0f2, groundLight: 0x77704f, fill: 1.15, fogNear: 110, fogFar: 760,
    flat: 0x6f7546, steep: 0x7d6a4c, track: 0x9a8565, rock: 0x85817a, layers: 0, ripples: 0,
    dust: 0xb29c7a, exposure: 0.95, clouds: 0.8,
  },
};
