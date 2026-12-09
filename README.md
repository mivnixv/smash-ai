# Smash AI

A Tauri desktop diagram editor with live graphs for [mivnixv/crew-ai](https://github.com/mivnixv/crew-ai). Download a desktop build from [GitHub Releases](https://github.com/mivnixv/smash-ai/releases).

## Diagram board

- Choose a tool, then click the canvas to place a square, circle, star, arrow, thick arrow, line, SVG calendar, text, or group.
- Select an item to edit its color and properties. Shapes can be resized from the corner handle or the inspector. The inspector also provides rotation and skew. Set a calendar’s month and year or edit a text label’s font size.
- Hold Shift and drag a rectangle around multiple items, then drag any selected item to move the selection. Shift-click toggles a single item.
- Scroll to zoom. Hold Space and drag, use the hand tool, or use middle-mouse drag to pan. Fit board reframes the diagram.
- Drag a thread into a group to stack it with the other threads. Drag it outside to detach it. Groups can shrink to fit their contents.
- Board edits are saved locally. Export SVG writes the entire board, including the current graph state.

## Live crew graphs

Install and configure [crew-ai](https://github.com/mivnixv/crew-ai) in the same user account and run it normally. Smash AI watches the local session transcripts under `~/.agents/crew-ai/sessions`. Active crew runs appear automatically on the board and in the sidebar. Use an eye button to center the graph. Click the eye next to a recent run to place its graph back on the board. The example session is labeled separately.

Smash AI reads crew activity locally. It requires no provider credentials of its own and does not launch crew commands. Exported SVG files include visible crew goals and assignments.

## Development

Install Node.js 22+, Rust 1.89+ and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform.

```sh
npm ci
npm run tauri dev
npm test
npm run build
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri build
```

`npm run dev` opens the editor for browser development with the example session. Live sessions and the native SVG save dialog are available in the desktop build. The release workflow builds macOS DMGs for Apple Silicon and Intel, a Windows x64 NSIS installer, and a Debian/Ubuntu x64 package.

Use `npm run tauri -- build --debug --no-bundle` to compile a desktop executable without packaging an installer. The release workflow builds both macOS architectures on Apple Silicon runners and caches Rust dependencies separately for each target. To warm the cache for future version tags, run **Desktop release** manually on `main` with publishing disabled. A version tag builds and publishes the installers.
