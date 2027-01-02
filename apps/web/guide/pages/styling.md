# Colours, text and effects

Everything about how a layer looks is on the right when you select it.

## Fill and stroke

**Fill** is the colour inside and **Stroke** is the line around it. Press the swatch to pick a colour, or type it, such as `#0066FF`.

## Corners and opacity

Set both under **Appearance**. Type a number on the keyboard to change opacity quickly: 5 is 50% and 0 is solid.

## Shadows and blur

Under **Effects** you can add a drop shadow, an inner shadow or a blur. Inner shadows do not show in an SVG export.

## Text

Under **Text** you find the font, weight, size, line height, letter spacing and alignment. Text can be underlined with a solid, dotted or dashed line.

## Fonts

These fonts come with Viewport and look the same for every visitor: Inter, DM Sans, Manrope, Outfit, Space Grotesk, Playfair Display, Lora, JetBrains Mono and Caveat. They are part of the page, so nothing is loaded from another site.

To use another font, press **Add a font file** and choose a `.woff2`, `.woff`, `.ttf` or `.otf` file of up to 1 MB. It becomes part of your design and of the pages you publish. Add one file for each weight, named as the maker named it, such as `Brandon-Bold.woff2`.

:::note
Check that the font's licence lets you use it on a website.
:::

You can also type the name of a font that is on your computer. That one is not part of the page, and visitors who do not have it see a similar font. The fonts that come with Viewport cover the Latin letters of most western European languages.

## Copy a look

Select a layer and press Ctrl+Alt+C. Select another one and press Ctrl+Alt+V. Only the look is copied.

## Colour tokens

A token is a colour with a name, such as `color.brand.primary`. Change the token and everything that uses it changes too.

1. Select nothing.
2. Press **+** next to **Colour tokens** and give it a name and a colour.
3. Pick the token where you choose a fill.

Developers get your tokens as CSS variables. See [Hand it to a developer](handoff.md#the-design-system).
