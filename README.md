# Wallpaper Studio

A free, self-contained wallpaper and backdrop editor designed to run on GitHub Pages. It has no build step, no server, no external API, no paid service and no account requirement.

## Open the studio

After GitHub Pages publishes the repository:

`https://yeoldmutantcarp.github.io/Wallpaper-Studio/`

## Publish with GitHub Pages

This repository is designed to publish from its root using GitHub Actions. The site is a static HTML/CSS/JavaScript app and has no build step, server, API key, account requirement or paid dependency.

Once the `Deploy Wallpaper Studio` workflow completes, open:

`https://yeoldmutantcarp.github.io/Wallpaper-Studio/`

## Features

- Wallpaper artboards for Full HD, QHD, 4K, ultrawide, phone and square formats, plus custom dimensions.
- Eight procedural backdrop recipes: Aurora, Nebula, Neon Horizon, Colour Mesh, Liquid Glass, Mountain Dusk, Abstract Waves and Digital Grid.
- Editable colour palettes, intensity and detail controls, plus random palette generation.
- Layer stack with visibility, opacity, blend modes, duplicate, delete, reorder and rename (double-click a layer name).
- Brush, eraser, line, rectangle, ellipse, text, gradient and colour-picker tools.
- Per-layer brightness, contrast, saturation and blur adjustments.
- Composition grid and safe-area guides.
- Undo/redo, image import as a layer, editable `.wallpaperstudio` project save/open, and PNG/JPEG/WebP export.
- High-resolution export uses the artboard's original dimensions, not the editor's zoom level.
- Responsive editor layout; the artwork is created locally in the browser.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `V` | Move / pan |
| `B` | Brush |
| `E` | Eraser |
| `L` | Line |
| `R` | Rectangle |
| `O` | Ellipse |
| `T` | Text |
| `G` | Gradient |
| `Ctrl + Z` | Undo |
| `Ctrl + Y` or `Ctrl + Shift + Z` | Redo |
| `Ctrl + S` | Save editable project |

## Run locally

Open `index.html` in a modern desktop browser. The studio is a static client-side app and does not need Node.js or a local server. The same files can be hosted from any static web host.

## Project format

`.wallpaperstudio` files are JSON documents containing the canvas dimensions, layer metadata, and lossless PNG data for each layer. They can be reopened in this studio. Exported wallpaper images are flattened for use as device backgrounds.

## Privacy and limits

Artwork remains in the browser unless you explicitly download it. No image is sent to an external API. This is a lightweight browser graphics editor focused on wallpapers and backdrops; it is not a full replacement for desktop GIMP/Photoshop features such as PSD compatibility, advanced masks, CMYK print workflows or non-destructive adjustment layers.
