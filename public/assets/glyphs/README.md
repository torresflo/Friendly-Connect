# Hieroglyph images

Drop the six hieroglyph images here, named exactly:

```
two-reeds.png
lion.png
twisted-flax.png
horned-viper.png
water.png
eye-of-horus.png
```

Until they exist, the picker shows each hieroglyph's name in a dashed tile —
the app works either way, it just looks plainer.

## Notes

- **Format**: `.png` by default. To use `.svg` or `.webp` instead, change
  `GLYPH_EXT` in [`src/assets/manifest.ts`](../../../src/assets/manifest.ts).
  That constant is the only place the extension appears.
- **Size**: they render up to about 96×96 CSS pixels, so 256×256 is plenty.
  Square, with transparency.
- **Colour**: the board is very dark (`#070c1a`), so light or gold artwork
  reads best. A drop shadow is applied for you.
- Do not rename the files — the id in the game file maps to the filename.
