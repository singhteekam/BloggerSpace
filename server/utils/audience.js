// Replace eight count/distinct calls (including arrays of every visitor ID) with
// one server-side rollup. An empty browser ID contributes views but never a visitor.
function audiencePipeline(today, week, month) {
  const inPeriod = (start) => ({ $sum: { $cond: [{ $gte: ["$timestamp", start] }, 1, 0] } });
  const known = { $ne: ["$_id", ""] };
  const visitors = (field) => ({ $sum: { $cond: [{ $and: [known, { $gt: ["$" + field, 0] }] }, 1, 0] } });
  return [
    {
      $group: {
        _id: { $ifNull: ["$visitorId", ""] },
        total: { $sum: 1 },
        today: inPeriod(today),
        week: inPeriod(week),
        month: inPeriod(month),
        first: { $min: "$dayKey" },
        last: { $max: "$dayKey" },
      },
    },
    {
      $group: {
        _id: null,
        todayViews: { $sum: "$today" },
        weekViews: { $sum: "$week" },
        monthViews: { $sum: "$month" },
        totalViews: { $sum: "$total" },
        todayUnique: visitors("today"),
        weekUnique: visitors("week"),
        monthUnique: visitors("month"),
        totalUnique: visitors("total"),
        identifiedViews: { $sum: { $cond: [known, "$total", 0] } },
        repeatVisitors: { $sum: { $cond: [{ $and: [known, { $ne: ["$first", "$last"] }] }, 1, 0] } },
      },
    },
    { $project: { _id: 0 } },
  ];
}

const emptyAudience = {
  todayViews: 0,
  weekViews: 0,
  monthViews: 0,
  totalViews: 0,
  todayUnique: 0,
  weekUnique: 0,
  monthUnique: 0,
  totalUnique: 0,
  identifiedViews: 0,
  repeatVisitors: 0,
};
module.exports = { audiencePipeline, emptyAudience };
