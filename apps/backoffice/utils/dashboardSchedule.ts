export type Interval = { start: number, end: number }

// Split at every boundary so overlapping intervals only contribute once.
export function scheduleMinutes(day: Interval, windows: Interval[], blocks: Interval[], bookings: Interval[]) {
  const overlaps = (item: Interval) => item.start < day.end && item.end > day.start && item.start < item.end
  const open = windows.filter(overlaps)
  const blocked = blocks.filter(overlaps)
  const booked = bookings.filter(overlaps)
  const boundaries = new Set([day.start, day.end])
  for (const item of [...open, ...blocked, ...booked]) {
    boundaries.add(Math.max(day.start, item.start))
    boundaries.add(Math.min(day.end, item.end))
  }
  let openTime = 0
  let blockedTime = 0
  let bookedTime = 0
  let previous = day.start
  for (const end of [...boundaries].sort((a, b) => a - b)) {
    const covers = (item: Interval) => item.start <= previous && item.end >= end
    const duration = end - previous
    if (open.some(covers)) {
      openTime += duration
      if (blocked.some(covers)) blockedTime += duration
      else if (booked.some(covers)) bookedTime += duration
    }
    previous = end
  }
  return {
    openMinutes: Math.round(openTime / 60000),
    blockedMinutes: Math.round(blockedTime / 60000),
    bookedMinutes: Math.round(bookedTime / 60000),
    freeMinutes: Math.round((openTime - blockedTime - bookedTime) / 60000),
  }
}
