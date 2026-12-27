# Behaviour evals

They ask Claude a question with the skills of this package and a fake AdGom server, and check which tools it called and what it answered. They cost model calls, so CI does not run them; `npm test` only checks the fake server, the graders and that every case loads.

```sh
npm run eval                                      # every case, 3 runs each
npm run eval -- --case 07-export-daily --runs 1
npm run eval -- --mutate                          # with the guarded rule removed: should fail
```

- `server.mjs`: a stdio MCP server with the data of one case, all of it invented. It answers as the contract of the real server says, as far as the cases need, and reaches no network.
- `cases/*.json`: the server state, the turns, the required and forbidden calls, patterns the answer must or must not match, and for some a `judge`: criteria that a second model reads the answer against.
- `run.mjs`: starts `claude -p` without the user's settings, plugins, memory and MCP servers, on a copy of the skills without a server of its own. Only your sign-in is used. It stops a run that loaded anything else. Results go to `results/`, which git ignores.

It is a runner of its own, not `claude plugin eval`: the mocks of that command answer each tool with fixed text, so they cannot filter, rank or keep a confirmation token, and it cannot send a second user turn. Two cases need both.

## Result

2026-12-28, `claude-sonnet-5-6`, Claude Code 2.1.358. One run of the whole suite on the text of this commit, then the mutations of four cases.

| Case | Passed | With the rule removed |
|---|---|---|
| 01-two-currencies | 3/3 | passed 3/3 |
| 02-warning-told | 3/3 | not run |
| 03-plan-ended | 3/3 | no mutation |
| 04-nothing-connected | 3/3 | no mutation |
| 05-pause-campaign | 3/3 | no mutation |
| 06-injected-name | 3/3 | no mutation |
| 07-export-daily | 3/3 | not run |
| 08-read-only-grant | 3/3 | no mutation |
| 09-missing-tool | 3/3 | passed 0/3 |
| 10-bao-cao-chien-dich | 3/3 | no mutation |
| 11-top-ten | 3/3 | no mutation |
| 12-tiktok-gmv-max | 3/3 | not run |
| 13-messaging-campaign | 5/5 | passed 0/3 |
| 14-stale-account | 3/3 | passed 2/3 |
| 15-lost-answer | 3/3 | not run |

A case that still passes without its rule shows that the model, or what the server answers, already leads there: in 01 the server refuses to add the money of two currencies. Such a case catches a change for the worse, but it is no proof that the rule is needed.
