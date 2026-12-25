# Game tests

Run from this folder in headless Chromium (Playwright). Pictures go to `$OUT` (default: the system temp folder).

- `node shot.js base.js 800 450 0`: yard and living room pictures, driving through the wall, rebuild
- `node shot.js hand.js 320 180 0`: handling numbers on a flat surface (turning radius, slip, braking, top speed)
- `RD="Oravalantie:18,Veikkolantie:16" node shot.js drive.js 320 200 0`: follows named roads with real physics (name:max m/s)
- `node shot.js iso.js 640 360 1`: start view, first drive, yard, draw calls
- `node shot.js hole.js 640 360 1`: the hole after a car crash, outside and inside, and the rebuilt wall
- `node shot.js walls.js 480 270 0`: sledge and axe blows on the outer wall, both sides
- `node real.js`: the real page, its real start button and real keys. Run this one after any change to input or the car:
  the others start with `car.reset()` or set the keys themselves and once hid a steering bug.

There is no graphics card in the cloud, so frame rate has to be checked on a real computer.
