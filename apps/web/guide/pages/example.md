# A full example website

Fold & Ember is a made-up bakery, designed from start to finish in Viewport. It has seven pages, each drawn for a desktop and for a phone. Click through it, or open the file and take it apart.

- [Visit the bakery](/example/)
- [Download the design file](/example/fold-and-ember.viewport)

![A customer opens the box, chooses a pickup time, types a promo code and switches the checkout to courier delivery](/guide/example-cart.webm)

## Open it in Viewport

1. [Download the design file](/example/fold-and-ember.viewport).
2. In the [editor](/app/), press **⋯**, then **Open project…**, and choose the file.
3. Under **Website pages**, press a page to go to it.

![The bakery in the editor: a page is opened, a day in the calendar is selected, and Dev and Prototype show how it works](/guide/example-editor.webm)

:::warning
The design you had open stays in your browser. Press **⋯**, then **Your designs**, to go back to it.
:::

## Watch it get built

The design file put together again in the editor, one layer after another. Every page, phone version and component is in it.

![A timelapse of the editor: the seven pages of the bakery fill up, one layer after another](/site/timelapse.webm)

## The pages

| Page | What is on it |
| --- | --- |
| [Home](/example/index.html) | Hero, today's bakes, the story, reviews, opening hours, a map and a newsletter |
| [Menu](/example/menu.html) | Category tabs, product cards with diet and allergy tags, quick add |
| [Product](/example/product.html) | Picture gallery, slicing, quantity with a running total, allergens |
| [Custom cakes](/example/custom-cakes.html) | Date picker, guest slider, dropdowns, words for the cake, picture upload |
| [Visit us](/example/visit-us.html) | Three shops with a switch for pickup or delivery, the team, wholesale |
| [Checkout](/example/checkout.html) | Store pickup against local courier on one page, with a confirmation |
| [Design system](/example/design-system.html) | Every colour, letter and component below |

## See it work

### Filter the menu

One element holds the whole catalogue. Each tab is a [state](states.md) of it that hides the other categories.

![Tabs filter the menu by category, and a cake slice is added to the box](/guide/example-menu.webm)

### Order a cake

The calendar, slider and dropdowns are ordinary layers with states. None of it is code.

![A date, a number of guests and a flavour are chosen, a picture is added and the form is sent](/guide/example-cake.webm)

### On a phone

The phone pages are screens of their own, so the menu, the cards and the order of things can differ. See [Phones and tablets](responsive.md).

![On a phone: the menu opens, a loaf is chosen, and three are added to the box](/guide/example-phone.webm)

## Every component

They are all on the **Design system** page of the file. Most of them are also under **Yours** on the left, ready to drag into the design.

### Colour

Colours are tokens. Change one under **Colour tokens**, and every layer that uses it follows.

![Eight colour swatches: Warm Cream, Espresso Dark, Terracotta Accent, Sage, Clay, Sage Tint, Sand and Paper](/guide/example-colour.jpg)

White words on Terracotta are hard to read at the size of a button, so buttons use the darker Clay.

### Typography

![The type scale from Display at 92 pixels to Small at 14, in Georgia and Inter](/guide/example-type.jpg)

### Buttons

![Primary, secondary and disabled buttons, and one that answers when pressed](/guide/example-buttons.jpg)

### Inputs

![Text fields in default, focus and error, dropdowns closed and open, a date picker, a slider, an upload area, a quantity stepper and a choice](/guide/example-inputs.jpg)

### Product cards

![A product card in stock, one sold out, and the diet and allergy tags](/guide/example-cards.jpg)

### Overlays

![The cart drawer, the first-visit offer and the toast that confirms something was added](/guide/example-overlays.jpg)

### Layout grid

![Twelve columns with margins of 80 for a desktop, and four columns with margins of 16 for a phone](/guide/example-grid.jpg)

## What it does not do

It is a design, not a shop. The box always holds the same three things, nothing you type is sent, and choosing a picture shows a sample. See [what Viewport does not do](limits.md).

The photographs are in the public domain. [Where each one came from](https://github.com/Pieter1821/viewport/blob/main/LICENSING.md#images-and-other-media).
