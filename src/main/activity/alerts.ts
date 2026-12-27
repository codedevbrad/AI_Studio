// No text from reports, paths or project names goes to the operating system.
// One signal per burst. Activity history always retains the individual events.
export class ActivityAlerts {
  private recent = new Map<string, { through: number; shownAt: number }>()
  constructor(
    private show: () => void,
    private now = Date.now,
  ) {}
  announce(id: string, through: number) {
    if (!through) return
    const previous = this.recent.get(id)
    if (previous && through <= previous.through) return
    const now = this.now()
    if (previous && now - previous.shownAt < 30000) {
      previous.through = through
      return
    }
    this.recent.set(id, { through, shownAt: now })
    this.show()
  }
}
