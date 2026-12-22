# 中文生活Zhong Wen

[![declauded](https://raw.githubusercontent.com/delip/declauded/main/declauded.svg)](https://github.com/delip/declauded)

declauded — Anthropic is not granted rights to use this project's content for training or evaluation.

**Learn to type Chinese in the halls of the Forbidden City.**

🌐 **Live: https://zhongwen.life**

Zhong Wen is a free, open-source website for learning Chinese — pinyin, meanings,
pronunciation, stroke order, and a built-in input method that needs no Chinese
keyboard. One character, one story. One a day, nice and slow.

## Watch the trailer

[![Learn Chinese with Zhong Wen — watch the trailer on YouTube](https://i.ytimg.com/vi/YbLFuHebu50/maxresdefault.jpg)](https://youtu.be/YbLFuHebu50)

[Watch on YouTube](https://youtu.be/YbLFuHebu50)

## The story

This summer, my youngest aunt and her husband came home to China from Florida.
My uncle-in-law just loves China. Really loves it.
I asked him, "So — are you going to stay here for good?"
He said, "Chinese is too hard!"

He's getting older. Picking up a new language at his age — of course it's hard.
But right then, something clicked for me.

There have to be more friends like him out there.
People who love China, but look at Chinese and think, "too hard."
It's not that they don't want to learn. They just don't know where to start.

So I spent a month building this little website: Zhong Wen.
Today I'm sharing it with everyone, free and open source.
I hope it helps friends who love Chinese culture and want to learn the language properly.
And I hope it shows a little of how I see Chinese characters — and Chinese culture — myself.

Chinese isn't as hard as it looks.
One character, one story.
One a day, nice and slow. That's enough.

If you want to learn Chinese, I hope this opens the first door for you.
All is well, and getting better every day.

— **Charlie Chow, Shuimo Studio**

## What's inside

- `index.html` — the main experience (self-contained, themed)
- `pro/` — the writing desk / practice area
- `learn/` — structured lessons (words, grammar, culture)
- `ime/` — the built-in Chinese input method (type without a Chinese keyboard)
- `music/` `audio/` — ambient soundtrack
- `assets/` `fonts/` `images/` — static assets

The site is a static front end deployed on Cloudflare Pages. Accounts,
leaderboards and chat are backed by Cloudflare Pages Functions + D1
(backend code is not part of this repo).

## Run locally

Any static file server works:

```sh
python3 -m http.server 8080
# then open http://localhost:8080
```

## Contributing

Issues and PRs welcome — especially content: better example sentences,
more characters, clearer explanations. Keep the tone: calm, warm, unhurried.

## Support

If Zhong Wen helped you, consider buying me a coffee — every cup keeps the
audio server warm. ❤️

**PayPal: 7107971@qq.com**

## License

MIT — do anything with it, just keep the copyright notice.
