# Deploying the net breakeven floor to all three lanes (2026-12-05)

Follows [BREAKEVEN_FLOOR_NET_20261205.md](BREAKEVEN_FLOOR_NET_20261205.md), which wrote the floor and proved the
arithmetic. This page is the deployment record: what each host checkout was running at 15:08Z, what replaced it,
what the first ticks on the new build read, and what is still unproved. The rules the lanes obey are
[TRADE_MODEL_SOP.md](TRADE_MODEL_SOP.md) §2.5-§2.6.

## 1. The route, and why "not on this PC" was not an answer

The host is reached over SSH with the key the repository keeps for it - the route in
[VPS_ACCESS_HANDOFF.md](VPS_ACCESS_HANDOFF.md) §3 and `VPS_DEPLOYMENT_STATUS_20261024.md` - not over RDP and not by a
secret in a command line.

| fact | value |
| --- | --- |
| route | `ssh -i D:\trading-agent-dashboard-codex\.local\vps-access\id_ed25519 Administrator@158.220.87.240` |
| host | `VMI3697641`, UTC, reachable at 15:06Z |
| mechanism | each step is a PowerShell script base64-encoded into `powershell -NoProfile -EncodedCommand`, run over that SSH session; nothing interactive |
| account file movement | `scp` with the same key onto the lane's own `tmp\` |
| what was **not** done | no RDP, no password, no change to a scheduled task, no `--confirm-live` run by hand, no test trade |

The local machine has no `C:\live-trading`, `C:\ftmo2` or `C:\ftmo3` and its `LiveTrading*` tasks are disabled; both
facts are about this PC and neither says anything about the host. The host's own tasks were left exactly as they
were (`LiveTradingTraderTick019`, `-ftmo2`, `-ftmo3` all `Ready`, every five minutes).

## 2. What the host was running at 15:08Z, before anything moved

| lane | checkout | HEAD | trader file | state file |
| --- | --- | --- | --- | --- |
| ftmo-1 | `C:\live-trading\runtime` | `411d141a` (detached) | 247,622 B, sha256 `33966DF9…7958`, mtime 2026-12-03T22:26Z | `04242A79…F823`, 200 placements, 1 position |
| ftmo-2 | `C:\ftmo2` | `e3406286` (detached) | the same bytes, same hash | `B3B7C123…FAF3`, 200 placements, 1 position |
| ftmo-3 | `C:\ftmo3` | `e3406286` (detached) | the same bytes, same hash | `C97368DB…6893`, 200 placements, 1 position (XAUUSD `206998898`) |

The three files were the same bytes and none of them was a committed blob: 247,622 is the 2026-12-03 breakeven commit
`b016efe2` (247,145 bytes as a blob) with CRLF line endings, which is how a checkout on Windows writes it. So the
host was running the version with the **20-point allowance**, copied in on 3 December, and each checkout's `status`
showed `M scripts/run-live-trading-trader.js` because its HEAD is older than that file.

Lane 1's tree also carried four local modifications from the daily-review workstream
(`build-trade-review-pdf.js`, `register-trade-review-task.ps1`, `run-trade-review-daily.ps1`,
`tests/trade_review_pdf.test.js`). They were not touched by this deployment.

## 3. Preflight: rollback first, then the commit read from the host's own store

1. **Rollback copies taken before anything else**, one per lane, at
   `<root>\tmp\rollback\run-live-trading-trader.js.20261205T150856Z` with a `.txt` beside it naming the sha256, the
   byte count, the checkout HEAD and the commit whose content it is (`b016efe2`). Each copy's hash was re-read and
   matched `33966DF9…7958`.
2. `git -C <root> fetch origin main` in all three checkouts. Lane 1 fast-forwarded its `origin/main` reference
   `8c46b6f9..74dbb7e5`, lanes 2 and 3 `e3406286..74dbb7e5`, so `origin/main` had moved on since the commit being
   deployed (automated data publishes) and every checkout now holds it.
3. The commit was then **read out of each checkout's own object store** and hashed there:
   `74d5e837:scripts/run-live-trading-trader.js` = `2e556093…9197`, 247,145 bytes, in all three. That is the same
   blob hash this PC computed from the same commit, so the file about to be deployed is the committed one, checked
   by the host rather than asserted by the PC.

## 4. The copy, and the gate before it

The file was staged on each lane as `tmp\deploy-incoming-63aac364.js` by `scp`, then:

| step | result, all three lanes |
| --- | --- |
| staged hash | `63AAC36452A1D122B574B85D79AE761B8468012DEBC9A03590DC02C3325E9DC6`, 251,259 bytes |
| `node --check` on the staged file | exit 0 (the first attempt staged it as `…incoming-63aac364` and node refused the unknown extension - the run aborted **before** any copy, and nothing was deployed on that attempt) |
| gate | no `run-live-trading-trader.js` process for that root and no lock file; waited 0 s on all three |
| copy | `Copy-Item -Force` over `scripts\run-live-trading-trader.js` |
| hash after | `63AAC364…9DC6`, 251,259 bytes, on all three |
| `node --check` after | exit 0 |
| `git status --porcelain -- scripts/run-live-trading-trader.js` | still exactly ` M`, i.e. nothing else in any tree moved |
| state file hash after | unchanged on all three (`04242A79…`, `B3B7C123…`, `C97368DB…`) |


## 5. The first ticks on the new build

Read at 15:18:43Z, from the host's own heartbeat and log, not from the published page:

| lane | first tick after the copy | heartbeat `code.sha256` | blob | checkout_head | armed |
| --- | --- | --- | --- | --- | --- |
| ftmo-1 | `2026-12-05T15:16:30.015Z` | `63aac364…9dc6` | `181e6fcf…` | `411d141a` | true |
| ftmo-2 | `2026-12-05T15:16:31.501Z` | `63aac364…9dc6` | `181e6fcf…` | `e3406286` | true |
| ftmo-3 | `2026-12-05T15:16:30.013Z` | `63aac364…9dc6` | `181e6fcf…` | `e3406286` | true |

`status: nothing_to_place`, `placements 0`, `cancellations 1` (a working limit whose target had been reached, on the
lane that carries one), `moves 1`. The state files are byte-identical to their pre-deploy hashes, so nothing was
reset, re-placed or re-selected by the deployment.

### The one open position, re-derived by the new code

Lane 3 carries XAUUSD `206998898` (short, 0.01 lot, fill 3783.22, target 3711.63, held stop 3797.41, risk 14.296).
The same position read by the previous build and by this one:

| | previous build (15:11:30Z) | this build (15:16:30Z) |
| --- | --- | --- |
| commission | 0.06 | 0.06 |
| swap paid | 0.27 | 0.27 |
| execution allowance | **0.20** (the 20-point term) | **absent** |
| costs, total | 0.53 | **0.33** |
| required (costs + 0.25) | 0.78 | **0.58** |
| breakeven level | 3782.44 | **3782.64** |
| net at the held stop | -14.72 | -14.52 |
| decision | `keep` | `keep` |

That is the whole change, measured on a live position: the floor moved 0.20 price units towards the fill because the
allowance is gone, and the stop the terminal holds (3797.41) was not touched - the trade has not reached 2R, and a
stop is never walked back.

## 6. Nothing was loosened, and nothing was sent

- The held stop on `206998898` is still 3797.41; the new floor of 3782.64 is *behind* it, so the `ahead` case applies
  and no amendment is proposed.
- `stops.reviewed` reads 1 on lane 3 and 0 on lanes 1 and 2 (no open position), `moves` 0, `placements` 0 and
  `cancellations` 0 in the 15:16 tick. **No `modify` and no order was sent by this deployment.**
- Every execution setting is unchanged: `--deviation 20` on the tool, the symbol's own `stops_level`, `--max-per-day
  unlimited`, `--settle-seconds 90`, the five-minute ticks and the three task wrappers as they were.

## 7. Rollback

Three lines, and the same three on each lane:

```powershell
Copy-Item -LiteralPath 'C:\ftmo3\tmp\rollback\run-live-trading-trader.js.20261205T150856Z' `
          -Destination 'C:\ftmo3\scripts\run-live-trading-trader.js' -Force
(Get-FileHash -Algorithm SHA256 'C:\ftmo3\scripts\run-live-trading-trader.js').Hash   # must read 33966DF9...7958
Get-Content 'C:\ftmo3\tmp\rollback\run-live-trading-trader.js.20261205T150856Z.txt'
```

Or `git -C C:\ftmo3 checkout b016efe2 -- scripts/run-live-trading-trader.js`, which restores the same content from
the checkout's own store (it writes the CRLF form on Windows). Neither touches the account, the state file, the
journal, the wrapper or any task. Reverting restores the 20-point allowance, which is looser than the owner's
current rule, so it is a repair for a broken build and not a policy choice.

## 8. What this deployment does not claim

- **No stop has been amended by this build on a live position.** The only open position has not reached 2R, so
  `stops.moves` for `63aac364…` is still empty. Broker acceptance of a *new* floor level, and the realised net after
  costs of a trade that exits at it, are both still open.
- **Each checkout is still behind the commit it now runs.** The file is the committed file; the checkout's HEAD is
  not. A `git checkout` of that HEAD would silently restore the older trader, so the rollback note above and the
  deploy record are the two places that say which file is which.
- **`origin/main` is `74dbb7e5`**, ahead of the commit deployed by automated data publishes. Nothing in them changes
  the trader.
- **The published page carries the rule, not the deployment.** `index.html` serves
  `script.js?v=20261205-breakeven-net` and the page states the net floor; that is publication, and it was already
  true before the host moved.

Deployed at 15:11:54Z (lanes 1 and 2) and 15:11:55Z (lane 3).
