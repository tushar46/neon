// The bar at rest. It only grows when there is something to show.
const compact = { width: 64, height: 64 };
// Room below a bar that rests at the bottom of the screen.
const gap = 14;

// Keep the bar's top center as its anchor. A panel that grows near a
// display edge may have to shift, but closing it should undo that shift.
// Dragging either size establishes a new anchor on the current display.
class BarBounds {
  // `low`: the bar starts at the bottom of the screen and sheets open upward.
  constructor({ low = false } = {}) {
    this.low = low;
  }

  // At fractional scale Electron can report a larger size than we set.
  fit(screen, current, size = this.last ?? current) {
    const { bounds, workArea } = screen.getDisplayMatching(current);
    // Electron can return a display even when the bar's screen is gone.
    if (
      current.x + current.width <= bounds.x ||
      current.y + current.height <= bounds.y ||
      current.x >= bounds.x + bounds.width ||
      current.y >= bounds.y + bounds.height
    )
      return this.place(screen.getPrimaryDisplay().workArea, null, size);
    return this.place(workArea, current, size);
  }

  // Where the bar hangs, for a sheet that should line up with it.
  anchor() {
    return (
      this.last && {
        center: this.center,
        top: this.last.y,
        bottom: this.last.y + this.last.height,
      }
    );
  }

  place(area, current, size = compact) {
    const within = (value, low, high) =>
      Math.min(high, Math.max(low, Math.ceil(value)));
    const width = within(size.width, compact.width, Math.min(area.width, 560));
    const height = within(size.height, compact.height, area.height - 24);
    if (!current) {
      this.center = area.x + area.width / 2;
      this.top = this.low
        ? area.y + area.height - compact.height - gap
        : area.y + 7;
    } else if (current.x !== this.last?.x || current.y !== this.last?.y) {
      this.center = current.x + (this.last?.width ?? current.width) / 2;
      this.top = current.y;
    }
    const x = Math.max(
      area.x,
      Math.min(
        Math.round(this.center - width / 2),
        area.x + area.width - width,
      ),
    );
    // A sheet keeps the same room below it as the bar had, up to the usual gap.
    const room = this.low
      ? Math.max(
          0,
          Math.min(gap, area.y + area.height - this.top - compact.height),
        )
      : 0;
    const y = Math.max(
      area.y,
      Math.min(this.top, area.y + area.height - room - height),
    );
    this.last = { x, y, width, height };
    return this.last;
  }
}
module.exports = { compact, BarBounds };
