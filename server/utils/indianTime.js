// Calendar days and clock times of the campaign and of the publishing plan are Indian time.
// Everything is stored in true UTC and only converted here.
const MINUTE = 60000;
const DAY_MS = 86400000;
const IST = 330 * MINUTE;

const dayOf = (at) => new Date(+new Date(at) + IST).toISOString().slice(0, 10);
const timeOf = (at) => new Date(+new Date(at) + IST).toISOString().slice(11, 16);
const atTime = (day, time) => new Date(+new Date(`${day}T${time}:00.000Z`) - IST);
const addDays = (day, n) => new Date(+new Date(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

module.exports = { MINUTE, DAY_MS, dayOf, timeOf, atTime, addDays, weekday, DAY, TIME };
