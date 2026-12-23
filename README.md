# KOMOREBI

A photoreal driving game in a Japanese forest that runs in the browser. Every mesh, texture, shader and sound is made in code, no downloaded models, images or audio.

![The car on a dirt lane between cedars](docs/media/hero.jpg)

*Komorebi* (木漏れ日) is the light that falls through leaves.

The pictures here come from the trailer. It was rendered offline in 4K with the engine of the game, so the game itself looks simpler while you drive.

[Watch the trailer](https://github.com/Leonxlnx/komorebi/releases/latest)

## Play

Download `KOMOREBI.html` from the [latest release](https://github.com/Leonxlnx/komorebi/releases/latest) and open it with a double click. It is one file with no server and no network. It needs WebGL 2, so a current Chrome, Edge or Firefox, and a real graphics card helps a lot.

| Key | Action |
|---|---|
| WASD or arrows | Drive |
| Space | Handbrake |
| C | Camera |
| R | Back to the lane |
| L | Lights |
| F | Photo mode |
| H | Hide the display |
| Esc | Pause |

A gamepad and touch work too. The interface is in English, German is in the settings.

## Five levels of detail

| Level | Made for |
|---|---|
| Low | computers without a real graphics card |
| Medium | integrated graphics |
| High | the look of Ultra in version 1.0 |
| Ultra | graphics cards, with extra undergrowth |
| Max | strong graphics cards, about three times the plant triangles of High |

Auto picks a level at the start and corrects it while you play. You can fix one in the settings.

High takes about half as long per picture as Ultra did in 1.0 and looks almost the same: 92 instead of 176 milliseconds in the maple lane at 1920 x 1080, on integrated graphics that were busy with other work. Max took 107 milliseconds there, Medium 82 and Low 56.

## What is in it

- Free drive, time trial against your own ghost, drift scoring, garage and photo mode
- Three routes with a cedar forest, maples, a bamboo grove, a creek ford, a waterfall, shrine gates and a mountain ridge
- Six kinds of weather and light, from sunbeams to a moonlit night
- Twelve hidden stone lanterns

![The car in front of the tea house in evening light](docs/media/teahouse.jpg)
![The car in the bamboo grove](docs/media/bamboo.jpg)

## How it works

three.js is only the base for WebGL 2. On top of it sits an own renderer: shadow cascades, a live reflection probe at the car, a geometry buffer with one light pass, ambient occlusion, a baked volume of sky visibility for the light under the trees, volumetric air, temporal upsampling, motion blur and a film grade.

- **Plants** are modelled leaf by leaf and needle by needle, then photographed into texture arrays while the game starts.
- **The landscape** is grown once by the build: lanes, erosion, creek, and the place of every plant.
- **The car** has its own design and its own driving model with tyres, drivetrain and surfaces.
- **The sound** is synthesised live: engine, tyres, forest, rain and music.

[docs/CONTRACT.md](docs/CONTRACT.md) describes the units, the render core and the interfaces between the parts.

## Build

```
npm install
npm run dev      # http://localhost:5175
npm run build    # writes KOMOREBI.html
```

The first build grows the landscape and takes a minute or two. Node 20 or newer.

## Credits

Built with Claude Opus 5.6 in Claude Code. three.js and esbuild are the only things that were not made for this game.

The music in the trailer is "Drums Epic Action" by Alec_Koff from [Pixabay](https://pixabay.com/music/rock-drums-epic-action-493411/). It is not part of the game.

## License

[MIT](LICENSE)
