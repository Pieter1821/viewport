# Design a website with an agent

An agent does its best work in steps: agree on a direction, design, look, fix, publish. `agent init` writes these steps into the folder, so you only need to describe the site.

## Say what you want

Say what the site is for, who reads it and how it should feel. Add anything that must be on it.

```txt
Design a website for Oven Street, a bakery in Woodstock, Cape Town.
For: people nearby who want to know what is fresh and when.
Pages: Home and Find us.
Idea: the page is a morning. Colours go from night, to dawn, to noon.
The round loaf is the O in the name. Very large type, no boxes.
Must have: three loaves with the time they are ready and the price,
opening hours, the address.
```

A brief with one clear idea gives a better page than a list of adjectives.

Put your pictures in the folder first, as PNG or JPEG files. Say what each one shows and where it comes from: the agent must give a source for every picture, because you need the right to use it.

## What the agent does

We made this page with a script that calls the MCP tools, the same ones your agent uses. The brief above is an example, and your agent will design a page of its own. These are the steps, with real answers from the tools:

![The whole page: a loaf as the O in Oven Street, a short story, three loaves at 05:00, 07:00 and 09:00 on night blue, dawn blue and orange, and Gone by noon on yellow](/guide/mcp-page.jpg)

1. **Starts a design.** `create_document` makes `bakery.viewport`.
2. **Designs a whole screen at once.** `add_layers` takes a tree of layers. This is the part with the opening words, shortened:

   ```json title="add_layers"
   {
     "layers": [
       {
         "type": "frame",
         "props": { "name": "Home", "width": 1440, "fill": "#FFB48A", "heightSizing": "hug" },
         "children": [
           {
             "type": "frame",
             "props": { "name": "Title section", "direction": "none", "width": 1440, "height": 816 },
             "children": [
               { "type": "text", "props": { "text": "Oven", "fontSize": 486, "fontWeight": 700, "fill": "#14163A", "enter": "rise" } },
               { "type": "text", "props": { "text": "Street", "fontSize": 486, "fontWeight": 700, "fill": "#14163A", "y": 374, "enter": "rise", "delay": 120 } }
             ]
           }
         ]
       }
     ]
   }
   ```

   Ready-made parts can sit between your own layers: `{ "component": "navbar" }`.

3. **Places the pictures.** `add_picture` puts the sky behind the words and the loaf on top of the O. `update_layer` names each picture for what it shows.
4. **Checks it.** `check_quality` found that the second word was too wide for a phone:

   ```json title="check_quality"
   {
     "fix": 2,
     "consider": 1,
     "findings": [
       { "severity": "fix", "screen": "Home", "problem": "“Title” is wider than a phone screen." },
       { "severity": "fix", "screen": "Home", "problem": "“Title” is cut off at the side of “Title section”." },
       { "severity": "consider", "screen": "Home", "problem": "“A round sourdough loaf with rings of flour” is cut off at the side of “Title section”." }
     ]
   }
   ```

5. **Fixes it and looks.** After the fix the check is clean. `get_screenshot` returns a picture of the screen on a desktop, a tablet or a phone.

   ![The same page on a phone](/guide/mcp-phone.jpg)

6. **Publishes.** `publish_site` writes `index.html` and `find-us.html` into the folder.

## Ask for changes

Talk about what you see. The agent finds the layer.

- "The letters touch. Give them a little more room."
- "Make the yellow at the end warmer."
- "Add a Find us page on the night blue, and link the button to it."
- "Show me dark mode."

## Work on the same design by hand

The agent and the editor use the same `.viewport` file, but not at the same time.

1. Open the file in the editor with **⋯**, then **Open project**.
2. Change it and save with Ctrl+S.
3. Ask the agent to go on. It reads the file again on its next step.

:::note
The editor shows the agent's changes only after you open the file again. If the file has changed in the meantime, Viewport does not overwrite it. It tells you, and you can keep your own version with **Save a copy**. This works in Chrome and Edge, which save to the real file. Other browsers download a new file each time you save.
:::

## Get better results

- **Ask for a direction first.** "Give me two art directions in words before you design."
- **Ask to see it.** `check_quality` finds faults that can be measured. It cannot tell whether the design is good.
- **Name layers for what they are.** Names such as "Navbar", "Footer" and "Prices section" become real parts of the web page.
- **Keep each request to one section** when you want to steer closely.

## What to know before you publish

- Forms accept typing, but nothing is sent anywhere. Connect a form service before you rely on one.
- Each screen becomes its own page. The first is the front page, and the others are named after their screens.
- To put the pages online, see [Host it yourself](hosting.md).
