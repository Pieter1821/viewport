# Collect feedback

Let a client point at your design, leave comments and approve it. This uses the command line on your own computer, so [set up Viewport](run-locally.md) first.

A link from **Publish** is for looking. For comments, use the review page on this page.

## Start a review

Save your design [as a file](saving.md#save-a-file), then run this in the Viewport folder:

:::tabs network
== This computer only
```sh
node packages/cli/dist/viewport.js share my-design.viewport
```
== Your local network
```sh
node packages/cli/dist/viewport.js share my-design.viewport --lan
```
:::

It prints a secret address. Open it, or send it to someone on the same network when you used `--lan`.

## What your client does

They click on the design to leave a comment there, and press **Approve** or **Request changes**. They type their name and need no account.

## Read the feedback

It is saved next to your design, in `my-design.viewport.review.json`. Keep the command running while people review.

## Someone outside your network

Put the address behind your own HTTPS hosting or a tunnel. Anyone with the link can then see the design and comment.

## Send one file instead

```sh
node packages/cli/dist/viewport.js review my-design.viewport -o review.html
```

This makes one page that you can send by email.
