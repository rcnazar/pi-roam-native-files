# Contributing

Issues and pull requests are welcome. The maintainer reviews and merges; nobody else can write to this repository. If you want something this plugin shouldn't do, a fork is a fine answer, and the license asks for nothing.

By opening a pull request you agree that your change is under the same [license](LICENSE).

## The most useful thing

Try a "not yet" row of the README's table and [say how it went](https://github.com/rcnazar/pi-roam-native-files/issues/new/choose). A model you use every day is one we can't all test.

## Run it

You need Node 26.15.1 or newer.

```sh
git clone https://github.com/rcnazar/pi-roam-native-files
cd pi-roam-native-files
npm install --ignore-scripts
npm run format   # Biome, with Pi Roam's rules
npm run check    # TypeScript, Biome and Pi Roam's own plugin check
npm test
```

`pi-roam plugin install <this folder>` adds your copy to a running Pi, and **Apply** on its Plugins page brings in each change. Use a Pi of its own for that (`pi-roam server --dir /tmp/try --port 8900`), not the one you work in.

## A model is wrong in the table

- **The catalog is wrong for everyone:** fix it at [models.dev](https://github.com/anomalyco/models.dev). Then `npm run update-catalog` here brings it in.
- **The catalog has no word for it** (Office files) or doesn't know a new family yet: `FAMILIES` in [`support.ts`](support.ts).
- **Only your server differs:** that is what the rules in Settings are for.

## Add a provider's format

One file in [`wire/`](wire), a line in [`wire/index.ts`](wire/index.ts) and a test in [`test/wire.test.ts`](test/wire.test.ts). An adapter says which files its format can write, how much one request holds, and where a file goes. It changes nothing else in the body. Test it against the body Pi really builds, not one you typed.

[How it works](docs/how-it-works.md) has the whole picture.

## Private things

Never commit or attach a real document, a key, or a path or name from your machine. The files in tests and pictures are all made up; keep it that way.
