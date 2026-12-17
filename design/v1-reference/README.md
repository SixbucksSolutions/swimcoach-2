# V1 reference renders

Every screen state of V1's page, for comparing V2 with it by eye. They are the check for the sizes, spacing and
weights in [`docs/brand.md`](../../docs/brand.md) section 8 (UX-262 and UX-263 in the
[UX ledger](../../contract/ux-ledger.md)). Unlike [`design/ui-mock/`](../ui-mock/README.md), which shows the approved
mock, these show the page as it runs.

## How they were made

| Item | Value |
| --- | --- |
| Page | `public/` at commit `dd36304` |
| Command | `node acceptance/ui/reference.ts --local public` |
| Browser | WebKit 27.2, Playwright 1.65.1's build `webkit-2388`, on Linux |
| `iphone-16-pro/` | 402 x 874 CSS px at 3x: 1206 x 2622 px |
| `ipad-air-11/` | 820 x 1180 CSS px at 2x: 1640 x 2360 px. The page lays itself out at 752 x 1082 (UX-220) |
| Resolution | 300 DPI, written in every PNG |
| Time | 3:10pm on March 3, 2027, in New York, on a paused clock |
| Files | 58 PNGs, 9.9 MB |

- **The data is made up.** Every project name and ask is invented (`acceptance/ui/reference/data.ts`). The numbers come
  from the contract's examples, so a swimcoach server worked them out; where no example has the state, such as
  a stalled card, a few fields are changed there.
- **Nothing moves.** Every fade, glide and arrival has ended. The breaths of the LIVE dot and GO TO KEYBOARD are held
  at the start of their cycle, where the dot is small and dim and the slot is its own red; `overview-breath-peak`
  holds them at mid-cycle.
- **The bell is dimmed**, as it is until the first tap (UX-224), except in the two `bell` renders.

## Comparing V2

Run the same command on V2, into another folder, then look at the two folders side by side. Both forms answer the
page's polls themselves and write nothing to the service:

    node acceptance/ui/reference.ts --local <V2's page folder> --out <folder>
    node acceptance/ui/reference.ts --config <file> --out <folder>

`--config` takes the command's own config file (`contract/cli.md`). `--only <text>` renders only the states whose name
holds the text. The same page on the same machine gives the same files, byte for byte, so a changed file here means a
changed page, browser or machine. Another machine MAY draw text slightly differently; compare by eye there.

These files are V1's. They MUST NOT be replaced with V2's, and SHOULD be made again, all of them, when V1's page changes
how it looks (RFC 2119 keywords).

## The states

| Name | What it shows |
| --- | --- |
| `overview-full-slots` | Full slots: three on the iPhone, four on the iPad. Gray, yellow and green. The iPhone's three names are shrunk to fit beside the RTR (UX-068) |
| `overview-full-slots-keyboard` | The same, with GO TO KEYBOARD in the first slot |
| `overview-half-slots` | Half slots: six on the iPhone, nine on the iPad. Both grays, the yellows, and the clock hands |
| `overview-half-slots-keyboard-review` | Half slots with GO TO KEYBOARD and the GO CODE REVIEW line |
| `overview-breath-peak` | The same board with both breaths at mid-cycle |
| `overview-scrolled` | More slots than fit, scrolled to the end: the GO CODE REVIEW line stays |
| `overview-small-blocks` | Two small blocks, under and over their hours |
| `overview-all-done` | Every project finished: "Nothing running." and the GO CODE REVIEW line |
| `overview-empty` | No project on the board |
| `overview-waiting` | No good poll yet: the Health box with an ellipsis, and no cards |
| `overview-stale`, `overview-offline`, `overview-sign-in` | The three warnings, over the board of `overview-half-slots-keyboard-review` |
| `overview-bell-on`, `overview-bell-off` | The bell once sound is live, and with Alerts off |
| `project-green`, `project-yellow`, `project-red` | One display of each color; the red one with its ask |
| `project-gray-silent`, `project-gray-too-early` | The two grays; the silent one with its flag |
| `project-done` | A finished project |
| `project-small-block` | A small block: no RTR, chart or tiles |
| `project-departed` | A project that left the board while its display was on screen, its notice just shown |

A name ending in `-bottom` is the same display scrolled to its end. It exists only where the display is taller than
the screen.

**Not V1's look:** the last two pixel rows of every iPad render are white. The browser adds them: at the page's scale it
shows 1082.14 CSS px and lays out 1082. A blank page at that scale has the same two rows, and one at scale 1 has
none.
