const { unsubscribeUrl } = require("../utils/unsubscribe");
const sendEmail = require("./mailer");
const { adminInbox } = require("../utils/brand");
const Newsletter = require("../models/Newsletter");
const User = require("../models/User");
const active = { status: "ACTIVE", isVerified: true, newsletterOptIn: true };
const groupSize = 10;
const emailKey = (s) => String(s).trim().toLowerCase();
const fail = (status, message) => {
  throw Object.assign(new Error(message), { newsletterStatus: status });
};

// Small, explicitly requested groups. No worker or automatic resend of uncertain deliveries.
async function dispatch(recipients, subject, message, mail = sendEmail) {
  const preheader = message
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);
  const failed = [];
  for (let i = 0; i < recipients.length; i += 3) {
    const chunk = recipients.slice(i, i + 3);
    const results = await Promise.allSettled(
      chunk.map(async ({ email }) => {
        const url = unsubscribeUrl(email);
        await mail(email, subject, '<div class="content">' + message + "</div>", [], {
          unsubscribeUrl: url,
          preheader,
          headers: { "List-Unsubscribe": "<" + url + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        });
      }),
    );
    results.forEach((r, j) => {
      if (r.status === "rejected") failed.push(chunk[j].email);
    });
  }
  return { sent: recipients.length - failed.length, failed };
}

async function run(body, admin) {
  const { requestId, offset, subject, message, selectedUsers } = body;
  if (
    typeof requestId !== "string" ||
    !/^[a-f0-9]{24}$/.test(requestId) ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    fail(400, "Refresh the newsletter page and try again.");
  const filter = { _id: requestId, sentBy: admin };
  if (offset === 0 && body.resume !== true) {
    if (
      typeof subject !== "string" ||
      !subject.trim() ||
      subject.length > 250 ||
      /[\r\n]/.test(subject) ||
      typeof message !== "string" ||
      !message.trim() ||
      message.length > 500000 ||
      !Array.isArray(selectedUsers) ||
      selectedUsers.length < 1 ||
      selectedUsers.length > 5000
    )
      fail(400, "Check the subject, message and subscriber list.");
    const unique = new Map();
    for (const recipient of selectedUsers) {
      if (
        typeof recipient?.value !== "string" ||
        recipient.value.length > 254 ||
        !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(recipient.value)
      )
        fail(400, "Invalid recipient.");
      const key = emailKey(recipient.value);
      if (!unique.has(key)) unique.set(key, { email: recipient.value });
    }
    if (await Newsletter.findById(requestId).select("_id").lean())
      fail(409, "This newsletter has already started. Check History.");
    const recipients = [...unique.values()];
    await Newsletter.create({
      ...filter,
      subject,
      message,
      recipients,
      recipientCount: recipients.length,
      offset: 0,
      delivery: "ready",
      sentCount: 0,
      failedCount: 0,
      skippedCount: 0,
      failedEmails: [],
      adminCopy: "pending",
    });
  }
  // Single atomic claim. A duplicate or a timed-out request cannot replay the same group.
  const campaign = await Newsletter.findOneAndUpdate(
    { ...filter, offset, delivery: "ready" },
    { $set: { delivery: "processing" } },
    { new: true },
  ).lean();
  if (!campaign) fail(409, "This group is already in progress or complete. Check History.");
  const chunk = campaign.recipients.slice(offset, offset + groupSize);
  let eligible;
  try {
    eligible = await User.find({ ...active, email: { $in: chunk.map((u) => u.email) } })
      .select("email")
      .lean();
  } catch (error) {
    // Safe to release only before any email is attempted.
    await Newsletter.updateOne({ ...filter, offset, delivery: "processing" }, { $set: { delivery: "ready" } });
    throw error;
  }
  const result = await dispatch(eligible, campaign.subject, campaign.message);
  let adminCopy = campaign.adminCopy;
  if (offset === 0) {
    adminCopy = "skipped";
    const copyTo = adminInbox();
    if (copyTo && !campaign.recipients.some((r) => emailKey(r.email) === emailKey(copyTo))) {
      try {
        await sendEmail(copyTo, campaign.subject, campaign.message);
        adminCopy = "sent";
      } catch {
        adminCopy = "failed";
      }
    }
  }
  const next = offset + chunk.length,
    done = next >= campaign.recipientCount;
  const summary = {
    sentCount: campaign.sentCount + result.sent,
    failedCount: campaign.failedCount + result.failed.length,
    skippedCount: campaign.skippedCount + chunk.length - eligible.length,
    adminCopy,
    offset: next,
    delivery: done ? "complete" : "ready",
  };
  const saved = await Newsletter.findOneAndUpdate(
    { ...filter, offset, delivery: "processing" },
    { $set: { ...summary, failedEmails: [...campaign.failedEmails, ...result.failed] } },
    { new: true },
  )
    .select("_id")
    .lean();
  if (!saved) fail(409, "Delivery status uncertain. Check History before taking further action.");
  return {
    ...summary,
    done,
    pause: result.sent === 0 && result.failed.length > 0,
    total: campaign.recipientCount,
  };
}
module.exports = { run, dispatch, active };
