# Trail Crawler: 4×4 Suspension Lab

An off-road driving sandbox in the browser. Every wheel hangs on its own spring and damper, the differentials really
are open or locked, and low range, a winch and live suspension readouts help you work out why you are stuck.

**Play it: https://yassinsolim.github.io/trail-crawler-web/**

![The Nomad crossing diagonal rock steps](docs/canyon.jpg)

## Rigs

| Rig | What it is for |
| --- | --- |
| Nomad | Rock crawler: short wheelbase, 480 mm of travel, light |
| Dune Runner | Trophy truck: 680 mm of travel for jumps and whoops |
| Atlas | Expedition 4×4: heavy, stiff, torque-rich diesel |

All three are original designs built from code. There are no model files, textures or brands.

## Courses

- **Red Rock Canyon**: ledges, a boulder garden, twisted ruts, diagonal steps and a tilted slab.
- **Golden Dune Sea**: fast sand, jump crests and an oasis.
- **Suspension Proving Ground**: a 30° articulation ramp, mogul pits, a log bridge, a side slope and a cliff only the
  winch can climb.

Each has ten gates to pass in order. Open **Tune** to jump straight to an obstacle.

## Try this

On the proving ground, jump to **Mogul climb** in 4L with the locks off and crawl up. The pits lift a wheel of each
axle, that wheel spins, and the rig stops. Press `L` and try again.

## Controls

| | Keyboard | Gamepad |
| --- | --- | --- |
| Drive, steer | `W` `A` `S` `D` or arrows | triggers, left stick |
| Brake | `Space` | A |
| Differential locks | `L` | X |
| 2WD, 4H, 4L | `G` | Y |
| Winch | `E` | B |
| Camera, next wheel | `C`, `V` | LB, RB |
| Recover | `R` | Back |
| Tuning | `T` | D-pad down |
| Photo mode | `P` | D-pad up |
| Sound, menu | `M`, `Esc` | Start opens the menu |

Drag to orbit and scroll to zoom. Phones and tablets get on-screen pads.

## How the physics works

`src/physics` runs at 120 Hz with four substeps and does not depend on the renderer.

- **Suspension**: each wheel has its own mass and moves along its strut against a spring and a damper that is softer in
  compression than in rebound. The chassis is a rigid body with six degrees of freedom.
- **Tyres**: thirteen points around the tread look for the ground, rocks and logs, so a wheel climbs a ledge instead of
  being lifted over it. Tread stiffness and load limit the grip along and across.
- **Differentials**: an open one gives both wheels equal torque. A locked one gives both equal speed. 4H and 4L lock
  the front and rear shafts together.
- **Low range**: 2.8 times the torque, and a lower top speed.
- **Winch**: a stretchy cable to the nearest post ahead. Its motor slows under load and stops at its limit.

It is a game, not an engineering tool: suspension links are drawn but do not carry loads, and the ground does not
deform.

## Development

```sh
npm ci
npm run dev
npm test         # physics, drivetrain, winch and course tests
npm run build
npx playwright install chromium
npm run e2e      # plays dist/ in Chromium; add a URL to test a deployed copy
```

Needs Node 24. Pushes to `main` are tested and published to GitHub Pages.

## License

[MIT](LICENSE). The Barlow Condensed typeface is under the SIL Open Font License.
