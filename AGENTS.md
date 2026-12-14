# Program the Flag Node.js controller

Work from this checkout’s root. Install Node.js 22+ and run `npm ci`.

## Reading order

1. Read [`bot/controller.mjs`](bot/controller.mjs) to understand the player's current strategy. Preserve their edits and change only what the request needs.
2. Read [GAME.md](GAME.md) for rules, state and lifecycle. For a specific task, start with [What do you want your bot to do?](GAME.md#what-do-you-want-your-bot-to-do).
3. Check [BOT_CONTRACT.md](BOT_CONTRACT.md) for callbacks and runner responsibilities.
4. Look up this SDK's methods and types in [API.md](API.md).
5. Use [PLAYER_GUIDE.md](PLAYER_GUIDE.md) to launch, test, connect and recover.

Prefer `bot/controller.mjs` for strategy changes. Local and Online Practice, matches and tournaments use it by default. The capture demo runs separate code. For a **Client** task such as changing formation during a score break, explain which lower-level calls are needed. Read the contract and API before changing the runner. Leave **Runner / CLI** tasks such as following fixtures to the launcher and runner.

## Strategy checks

- Use `context.teamId` to find your units and the resolved configuration for territory, spawns and flags. Test both sides. Preserve the starter’s 1v1 rotation toward the opposing flag unless your strategy needs another heading. You can change facing while keeping the assigned position.
- The runner calls `setup` in the lobby and `inputs` only during play. Export `onReset(reason, context)` to clear match memory when `reason === "match"` before the next setup. A `"round"` reset leaves the match clock running and skips setup.
- For a timed opening, use `context.elapsedSeconds < 3` inside `inputs`. The runner derives seconds from `context.tick` and the configured tick rate. Pauses freeze the clock and score breaks advance it. Callbacks can skip ticks. Recheck a host reset without restarting the process. See the [working example](README.md#controller-lifecycle).
- On every `inputs` call, return one command for each of your free units, even while waiting. For neutral units, set `forward`, `lateral` and `turn` to zero. Returning `[]` skips the entire send. The SDK handles pacing and can omit neutral rows when sending a batch.
- Check possession before targeting a flag.

## Check the edit

```sh
npm run play -- bot check bot/controller.mjs
npm run play -- bot test
```

These check the build and offline controller lifecycle. Choose a [Practice scenario](GAME.md#testing-strategies) that demonstrates the requested behavior. With permission, use the [player menu](PLAYER_GUIDE.md) to sign in and start private 1v1 Practice.

```sh
npm run play -- practice --preset 1v1
```

Keep it running to watch. In another terminal run `npm run play -- practice-summary ARENA_ID` with the watch link’s `watch` value. Verify one runner, accepted input and the requested movement. A point can also come from jailing the other team.

Keep passwords, cookies and keys private. Ask before joining any event. Share the watch link privately while it works, return exact relaunch commands and identify untested cases.
