// The arithmetic of the improvement campaign: which day gets how many blogs, and at what
// time. Pure functions, so the preview before Start and the scheduler use the same rules.
const { dayOf, atTime, addDays, weekday } = require("./indianTime");

const DEFAULT_SLOTS = ["06:00", "10:00", "14:00", "18:00"];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

// Settings saved before slots existed get the defaults.
const configOf = (s) => ({
  days: s.campaignDays ?? 15,
  slots: s.slots?.length ? [...s.slots].sort() : DEFAULT_SLOTS,
  weekdays: s.weekdays?.length ? s.weekdays : ALL_DAYS,
  cap: s.dailyCap ?? 50,
});

// 40 in four slots: 10, 10, 10, 10. 39: 10, 10, 10, 9.
const shares = (target, n) => Array.from({ length: n }, (_, i) => Math.floor(target / n) + (i < target % n ? 1 : 0));

const windowOf = (c, startedAt) => { const first = dayOf(startedAt); return { first, last: addDays(first, c.days - 1) }; };
function eligibleDays(c, from, last) {
  const out = [];
  for (let d = from; d <= last && out.length < 400; d = addDays(d, 1)) if (c.weekdays.includes(weekday(d))) out.push(d);
  return out;
}
// Spreads what is left over the days that are left, front-loaded, and never above the cap:
// 1,185 in 30 days gives 40 on each of the first 15 days and 39 on each of the others.
const dayTarget = (c, left, daysLeft) => (daysLeft > 0 ? Math.min(c.cap, Math.ceil(left / daysLeft)) : 0);

/** The whole campaign from `now` on, as it would run if every slot is used. */
function calendar(c, { left, startedAt, now = Date.now(), startNow = false }) {
  const from = Math.max(+new Date(startedAt), now);
  const { first, last } = windowOf(c, startedAt);
  const today = dayOf(from);
  const days = eligibleDays(c, today > first ? today : first, last);
  const out = [];
  let rest = left;
  days.forEach((day, i) => {
    const target = dayTarget(c, rest, days.length - i);
    const share = shares(target, c.slots.length);
    let room = Math.min(target, rest);
    const take = (n) => { const k = Math.min(n, room); room -= k; return k; };
    const slots = [];
    if (startNow && i === 0 && day === today) slots.push({ time: "now", count: take(Math.max(...share, 0)) });
    c.slots.forEach((time, k) => { if (+atTime(day, time) >= from) slots.push({ time, count: take(share[k]) }); });
    const count = slots.reduce((n, x) => n + x.count, 0);
    rest -= count;
    out.push({ day, count, slots });
  });
  return { days: out, planned: left - rest, unplaced: rest, first, last };
}

// The newest slot of today that has begun. Earlier ones that were missed are not made up
// for on the same day: what is left is spread again over the days that remain.
function currentSlot(c, { now, startedAt }) {
  const day = dayOf(now);
  if (!c.weekdays.includes(weekday(day))) return null;
  const index = c.slots.findLastIndex((t) => +atTime(day, t) <= now && +atTime(day, t) >= +new Date(startedAt) - 60000);
  return index < 0 ? null : { id: `${day}T${c.slots[index]}`, day, index, at: atTime(day, c.slots[index]) };
}
function nextSlot(c, { now, startedAt }) {
  const from = Math.max(now, +new Date(startedAt) - 60000);
  const { last } = windowOf(c, startedAt);
  for (let d = dayOf(from), i = 0; d <= last && i < 400; d = addDays(d, 1), i += 1) {
    if (!c.weekdays.includes(weekday(d))) continue;
    const t = c.slots.find((x) => +atTime(d, x) > from);
    if (t) return atTime(d, t);
  }
  return null;
}

// When the campaign clock begins. A day without a start time left does not use up one of the
// days: started in the evening after the last slot, a 30-day campaign begins tomorrow.
function beginning(c, { startDate, now = Date.now(), startNow = false }) {
  const from = startDate > dayOf(now) ? +atTime(startDate, "00:00") : +new Date(now);
  if (startNow && dayOf(from) === dayOf(now)) return new Date(from);
  const next = nextSlot({ ...c, days: 400 }, { now: from, startedAt: from });
  return next && dayOf(next) > dayOf(from) ? atTime(dayOf(next), "00:00") : new Date(from);
}

module.exports = { beginning, configOf, shares, windowOf, eligibleDays, dayTarget, calendar, currentSlot, nextSlot, DEFAULT_SLOTS, ALL_DAYS };
