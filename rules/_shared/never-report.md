Companion handles dropped connections and changed settings well: it calls `configUpdated()` when settings are saved, `destroy()` when a connection is disabled or deleted, and it restarts a module that crashes. Earlier reviews were far too careful here, and most of those findings were removed.

Never report:

- Settings saved while a request or poll is under way.
- An error or crash that only happens while the connection is being removed or its settings are saved, during a connection attempt or while the device can't be reached.
- Late events from an old socket, or polls that overlap.
- A status that flickers while reconnecting.
- A connection that doesn't come back after a drop or a device restart. Many devices have no good way to notice.
- How often the module retries, or that it never stops trying.
- Missing request timeouts.
- Old values shown while the device is away.
- Edge cases of device discovery.
- Errors that are caught, or that can't realistically happen.
- Anything about other apps that use Companion presets, such as Bitfocus Buttons.
- Missing tests, test quality or coverage.
- Template files, build errors and lint errors. Scripts already check those.

Trust the maintainer's knowledge of the device. If a finding needs an assumption about how the **device** behaves and the code is written differently, leave it out.

Always report what the module starts and doesn't stop: timers, intervals, sockets, listeners, browsers and child processes that keep running after `destroy()`, or next to new ones after `configUpdated()`.
