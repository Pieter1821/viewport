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

Pick a font from the list, or type the name of one that is on your computer.

:::note
Fonts are not part of a published page. If a visitor does not have the font, their browser uses a similar one, and lines can break in other places. Segoe UI, Arial and Georgia are on many computers. Check your page on another device before you send it.
:::

## Copy a look

Select a layer and press Ctrl+Alt+C. Select another one and press Ctrl+Alt+V. Only the look is copied.

## Colour tokens

A token is a colour with a name, such as `color.brand.primary`. Change the token and everything that uses it changes too.

1. Select nothing.
2. Press **+** next to **Colour tokens** and give it a name and a colour.
3. Pick the token where you choose a fill.

Developers get your tokens as CSS variables. See [Hand it to a developer](handoff.md#the-design-system).
