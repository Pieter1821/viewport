# Cloud assistants

An assistant that runs in the cloud, such as Grok Bot, cannot start a program on your computer. Give it a web address instead.

## Start the server with an address

```sh title="Terminal 1"
node packages/cli/dist/viewport.js mcp --dir ../my-site --write --http
```

It prints a secret address, such as `http://127.0.0.1:7717/mcp/` followed by 48 letters and numbers. Use `--port` for another port.

For now only your own computer can reach it.

## Put it online

Use a tunnel that gives you an HTTPS address. This example uses [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/), which you install separately:

```sh title="Terminal 2"
cloudflared tunnel --url http://localhost:7717
```

It prints an address such as `https://some-words.trycloudflare.com`. Put the secret path behind it, and add the whole address to your assistant as a custom MCP server or connector:

```txt
https://some-words.trycloudflare.com/mcp/<your secret path>
```

:::warning
Anyone who has the full address can read and change the designs in that folder while the server runs. Do not post it anywhere. Use a folder that holds only this project.
:::

## Stop it

Press Ctrl+C in both terminals. The secret path changes each time you start the server, so an old address stops working. Give your assistant the new one next time.

## Let it look only

Leave out `--write` and the assistant can read the designs, take screenshots and get code, but change nothing.

```sh
node packages/cli/dist/viewport.js mcp --doc ../my-site/bakery.viewport --http
```
