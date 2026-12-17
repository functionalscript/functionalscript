## A released pin can leave a kept key

**Priority:** P4
**Status:** open

Later / open question. C5 is dropped: `keep()` still writes each live cell's count into `kept`, and a witness of a kept IR closure that captured a host function found no failure in either order, pin then `keep()` or `keep()` then pin. After release, the call is refused and the captured host cell is gone.

The open point is bookkeeping, not a live cell. When `keep()` runs before the pin, release can leave `live()` as `[[handle, 0]]`: `kept` still names the handle and the cell is already deleted. `live()` reports that stale key as count 0. No host cell leaks. Whether `keep()` or release should drop a kept key whose cell is gone is undecided, and it is not a C5 fix.
