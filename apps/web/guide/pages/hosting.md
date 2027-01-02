# Host it yourself

Put your pages on your own address. What you download is plain HTML, so any web host will do.

## Get the files

Press **⋯**, then **Download files**. A website with one page is one HTML file. With several pages you get a zip with one file for each, and `index.html` is the front page.

Or use the command line:

```sh
node packages/cli/dist/viewport.js publish my-site.viewport -o site/index.html
```

## Put them online

Upload everything to the folder your host serves. Hosts such as Netlify, Vercel, Cloudflare Pages and GitHub Pages take a folder of HTML files as it is.

Everything a page needs is in its file, pictures included. There is nothing to install and nothing to build.

## Before you go live

- Open the page on a phone.
- Click through every link.
- Connect a form service if your page has a form. Published forms do not send anything.
- Check your [fonts](styling.md#fonts) on a computer that does not have them.

## Update it

Download again and replace the files. Changes you made in the HTML by hand are lost, so keep your `.viewport` file as the original.

To host the editor itself, see [Run Viewport on your computer](run-locally.md#host-the-editor).
