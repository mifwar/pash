# pash

A keyboard-first TUI for browsing, searching, previewing, and transient-copying
entries from a [`pass`](https://www.passwordstore.org/) (Unix password store)
tree. Wraps your existing `passc` + `tc` pipeline so copied secrets never land
in Raycast / Maccy / Flycut clipboard history.

![pash browsing a password store: tree on the left, masked entry details on the right](docs/screenshot.png)

While filtering (`/`), the tree becomes a ranked list of matching entry paths
with the matched characters highlighted.

## Install

### Prebuilt native binary (recommended — no Node / nvm required)

Downloads a ~2 MB standalone native binary for macOS or Linux into `~/.local/bin/pash`:

```sh
curl -fsSL https://raw.githubusercontent.com/mifwar/pash/main/install.sh | sh
```

### Build from source

Requires [Blood](https://blood-lang.org) (`v0.0.23+`) and a C compiler (`clang` via Xcode CLT on macOS). Compiles to a ~600 KB standalone native executable and installs to `~/.local/bin/pash`:

```sh
git clone https://github.com/mifwar/pash.git
cd pash
blood build --release -o "$HOME/.local/bin/pash"
```

To build locally without installing, run `blood build --release -o dist/pash`.

## Usage

```sh
pash                 # open the TUI against $PASSWORD_STORE_DIR ?? ~/.password-store
pash --store ~/work  # one-shot store override (or: pash ~/work)
pash --help          # full key reference
```

### Key bindings

| Key                          | Action                                                |
| ---------------------------- | ----------------------------------------------------- |
| `j` / `k`                    | Move selection                                        |
| `g` / `G`                    | Top / bottom                                          |
| `Ctrl-d` / `Ctrl-u`          | Half page down / up                                   |
| `h` / `←`                    | Collapse group / jump to parent                       |
| `l` / `→` / Enter (on group) | Expand group                                          |
| `Enter` (on entry)           | Transient-copy password via `passc`                   |
| `p`                          | Toggle full-body preview (plaintext on screen)        |
| `/`                          | Filter (fuzzy; `↑`/`↓` or `Ctrl-n/p` to move)         |
| `i`                          | Insert new entry (auto-generate with rules or manual) |
| `e`                          | Edit password (masked input; keeps metadata)          |
| `y`                          | Copy `pass <path>` (to hand to scripts/agents)        |
| `Esc`                        | Hide preview / clear filter / cancel                  |
| `R`                          | Reload store from disk                                |
| `?`                          | Toggle full help                                      |
| `q` / `Ctrl-c`               | Quit                                                  |

### Security

The right pane shows **non-secret frontmatter only** by default
(login, url, email, otpauth, notes). The password is masked as
`••••••••  N chars`. Hit `p` to reveal — the pane divider turns red
while plaintext is on screen. Moving to another entry hides it again.

The metadata-only default means you can browse, disambiguate, and
copy without ever exposing a secret to your terminal. `Enter` is the
safe default; `p` is the explicit "show me" gate.

## Browser extension

`browser/` is a small extension for Ardia, Chrome and other Chromium browsers. It
searches the same store and fills the login and password into the page, without the
clipboard. It needs `pass`, a graphical pinentry (`pinentry-mac`) and Python 3.

1. Register the helper: `./browser/pash-host install`. That is for Ardia on macOS. For
   another browser, add its `NativeMessagingHosts` folder, for example
   `~/Library/Application Support/Google/Chrome/NativeMessagingHosts`.
2. On the browser's extensions page, turn on developer mode, choose **Load unpacked** and
   pick the `browser` folder.

Both point at this checkout, so keep it in place, and run step 1 again if you move it.
Each browser profile loads it separately, and needs its own reload after a change.

`Ctrl+Shift+L` opens it. Type to search, `Enter` to fill, `Esc` for `j`/`k`. It never
submits the form. The browser stores which entry names you used on which site, never
logins or passwords.

- **Sites:** an entry with a URL (`# URL:`, `url:` or a bare link) only fills on that site
  and its subdomains. The first time you use an entry on a site it asks, and `y` fills. On
  unencrypted `http` pages it always asks.
- **Copy:** `Cmd+Enter` copies the password instead (macOS), after Touch ID or your Mac
  password, and clears it after 15 seconds. Clipboard histories are told to skip it, and it
  stays off Universal Clipboard.

It does not fill login forms inside iframes or shadow DOM. Copy the password for those.

## Development

```sh
blood check
blood test
node --test browser/search.test.js
python3 browser/test_host.py
blood build --release -o dist/pash
PASH_PASS=./testdata/scripts/fake-pass.sh PASH_PASSC=./testdata/scripts/fake-passc.sh ./dist/pash --store ./testdata/store
```

## Configuration

`~/.config/pash/config.toml` is honored in v0.2. v0.1 reads:

- `$PASH_PASSC` — override the `passc` binary path (test hook)
- `$PASH_PASS` — override the `pass` binary path (test hook)
- `$PASSWORD_STORE_DIR` — standard `pass` env var

## Why

The existing flow is `passc email/gmail` — type the full path every time, no
search, no preview, no OTP, no generation. `pash` is the missing desktop
front-end and plugs straight into the transient-copy infra so secrets don't
leak into clipboard history.

## License

MIT
