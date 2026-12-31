const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const pako = require("pako");
const fs = require("fs");
const Blog = require("../models/Blog");
const sendEmail = require("../services/mailer");
const { adminInbox } = require("../utils/brand");
const { checkBlogDuplicate } = require("../utils/checkBlogDuplicate");
const { stripCodeFence } = require("../utils/aiContent");

// EDITORIAL POLICY — this router GENERATES drafts and nothing else.
// A generated article is saved as ADMIN_DRAFT (Admin → Admin Blogs → Drafts), marked
// contentOrigin: "AI_GENERATED". It goes live only when an admin opens that one
// article, checks it, and publishes it with a note. There is no bulk approval, and
// the Blog model refuses any save that tries to publish without an approval.

// Lazily build the Google Sheets client on first use. `googleapis` is a very
// heavy require and reading the service-account file happens synchronously — doing
// either at module load slows down Firebase's deploy-time code analysis enough to
// blow its 10s budget ("Cannot determine backend specification"). Defer both until
// an auto-write route actually needs Sheets.
let _sheets = null;
function getSheets() {
  if (_sheets) return _sheets;
  const { google } = require("googleapis");
  const credentials = JSON.parse(
    fs.readFileSync("./config/gsheets-service-account.json", "utf8")
  );
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  _sheets = google.sheets({ version: "v4", auth });
  return _sheets;
}

const fetchNextRowFromSheet = async () => {
  try {
    const dataGsheet = await getSheets().spreadsheets.values.get({
      spreadsheetId: process.env.SHEET_ID,
      range: "Sheet1!2:2",
    });
    // console.log("D Sheet: ", dataGsheet)
    return dataGsheet.data.values[0];
  } catch (error) {
    console.log("Error occured: ", error);
    return {};
  }
};

const slugify = (title) => {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .replace(/\s+/g, "-");
};

const createNewAIContent = async (title) => {
  try {
    const { GoogleGenAI } = require("@google/genai"); // lazy — keep it out of module load
    const ai = new GoogleGenAI({ apiKey: process.env.GOOGLE_GENAI_API_KEY });

    // const prompt = `Write a blog in HTML format for the title: "${title}".
    //   Use proper HTML tags like <h1>, <p>, <ul>, <li>, <strong>, etc.
    //   Do NOT include <html>, <head>, or <body> tags. Only the content inside.`;

    const prompt = `
Write a detailed, well-structured blog post in clean HTML format for the title: "${title}". 

Guidelines:
- Use proper semantic HTML tags like <h1>, <h2>, <p>, <ul>, <li>, <code>, <pre>, <strong>, <em>, etc.
- Do NOT include <html>, <head>, or <body> tags — only the inner HTML content.
- Ensure the content is SEO-friendly, informative, and easy to read.
- If the topic is technical, include clear explanations with accurate and formatted code examples inside <pre><code> blocks.
- Avoid restating the title at the beginning of the content.
- Do NOT end with phrases like "Would you like me to create visuals or examples for this?" or similar meta text.
- Maintain a professional and engaging tone throughout.
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });
    const data = stripCodeFence(response.text);
    if (!data) throw new Error("The AI model returned no content.");

    const compressedContentBuffer = pako.deflate(data, { to: "string" });
    const compressedContent = Buffer.from(compressedContentBuffer).toString(
      "base64"
    );
    // console.log(data);
    return compressedContent;
  } catch (error) {
    console.log("Error generating AI blog:", error);
    throw error; // the caller keeps the topic in the sheet so it can be retried
  }
};

const deleteRowFromSheet = async () => {
  try {
    const spreadsheetId = process.env.SHEET_ID;
    const sheetName = "Sheet1";
    const rowNumber = 2; // delete row 2

    // get sheetId (required for batchUpdate)
    const sheetMeta = await getSheets().spreadsheets.get({ spreadsheetId });
    const sheet = sheetMeta.data.sheets.find(
      (s) => s.properties.title === sheetName
    );
    const sheetId = sheet.properties.sheetId;

    await getSheets().spreadsheets.batchUpdate({
      spreadsheetId,
      resource: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: "ROWS",
                startIndex: rowNumber - 1, // 0-based index
                endIndex: rowNumber, // exclusive
              },
            },
          },
        ],
      },
    });
    console.log("1 Row deleted");
  } catch (error) {
    console.log("Error....", error);
  }
};

router.get("/nextblog", async (req, res) => {
  try {
    const fetchedRow = await fetchNextRowFromSheet();
    if (!fetchedRow || Object.keys(fetchedRow).length === 0) {
      return res.status(404).json({ message: "No record found in sheet!!" });
    }
    const [title, category] = fetchedRow;
    const slug = slugify(title);
    const tags = fetchedRow[2]
      ? fetchedRow[2].split(",").map((tag) => tag.trim()).filter(Boolean)
      : [];

    // A topic that already exists would never save. Drop it from the queue so it does
    // not block the next one, and do not spend an AI call on it.
    const duplicate = await checkBlogDuplicate(Blog, { title, slug });
    if (duplicate) {
      await deleteRowFromSheet();
      return res.status(409).json({ message: `Skipped "${title}": ${duplicate}` });
    }

    const content = await createNewAIContent(title);
    const savedBlog = await new Blog({
      slug,
      title,
      content,
      category,
      tags,
      authorDetails: new mongoose.Types.ObjectId(process.env.AUTO_WRITTEN_BLOG_USERID),
      status: "ADMIN_DRAFT",
      contentOrigin: "AI_GENERATED",
      lastUpdatedAt: new Date(new Date().getTime() + 330 * 60000),
    }).save();
    await deleteRowFromSheet(); // only after the draft is safely stored

    const html = `
  <div class="content">
    <h2>New AI draft needs your review</h2>
    <p>This draft is <strong>not published</strong>. Check the facts, code and originality before you publish it.</p>
    <div class="info-box"><strong>Title:</strong> ${title}<br><strong>Category:</strong> ${category}</div>
    <p><a class="btn" href="${process.env.FRONTEND_URL}/admin/adminblogs/edit/${savedBlog._id}">Review draft</a></p>
  </div>`;
    await sendEmail(adminInbox(), "AI draft waiting for review — BloggerSpace", html)
      .catch((error) => console.error("Error sending email:", error));

    res.status(201).json({ message: `Draft created: ${title}. Review it in Admin Blogs before publishing.`, blogId: savedBlog._id });
  } catch (error) {
    // The topic stays in the sheet, so nothing is lost and the run can be repeated.
    console.error("AI draft generation failed:", error);
    res.status(500).json({ message: "The draft could not be created. The topic is still in the sheet." });
  }
});

// Bulk publishing without review was removed. The route stays so that an old button or
// an external scheduler gets a clear answer instead of silently publishing.
router.all("/autopublish", (req, res) => {
  res.status(410).json({
    error: "autopublish_disabled",
    message: "Automatic publishing is disabled. Review and publish each blog individually.",
  });
});

// const fs= require('fs');
// const { google } = require("googleapis");
// const credentials = JSON.parse(fs.readFileSync("./config/gsheets-service-account.json", "utf8"));

// const auth = new google.auth.GoogleAuth({
//   credentials,
//   scopes: ["https://www.googleapis.com/auth/spreadsheets"],
// });

// async function saveToGoogleSheet(data) {
//   const sheets = google.sheets({ version: "v4", auth });

//   const values = data.map((item) => [
//     item.firstName,
//     item.lastName,
//     item.email,
//     item.phone,
//     item.plan,
//     item.premium_amount,
//     item.start_policy_date,
//     item.end_policy_date,
//   ]);

//   const dataGsheet= await sheets.spreadsheets.values.get({
//     spreadsheetId: process.env.SHEET_ID, range: "Sheet1!3:3"
//   });
//   console.log(dataGsheet.data.values[0])
//   // await sheets.spreadsheets.values.append({
//   //   spreadsheetId: process.env.SHEET_ID,
//   //   range: "Sheet1!A2", // Adjust based on your sheet structure
//   //   valueInputOption: "RAW",
//   //   requestBody: { values },
//   // });

//   console.log("Data saved successfully!");
// }

// const exampleData = [
//   {
//     firstName: "John",
//     lastName: "Doe",
//     email: "johndoe@example.com",
//     phone: "+1234567890",
//     plan: "Gold Plan",
//     premium_amount: 50000,
//     start_policy_date: "2025-01-01",
//     end_policy_date: "2026-01-01",
//   },
// ];

// saveToGoogleSheet(exampleData).catch(console.error);

// router.get("/fetch-next", async (req, res) => {
//   try {
//     const dataGsheet = await sheets.spreadsheets.values.get({
//       spreadsheetId: process.env.SHEET_ID,
//       range: "Sheet1!3:3",
//     });
//     console.log(dataGsheet.data.values[0]);

//     // await sheets.spreadsheets.values.update({
//     //   spreadsheetId: process.env.SHEET_ID,
//     //   range: "Sheet1!A3:D3", // Which cells to update
//     //   valueInputOption: "RAW", // or "USER_ENTERED"
//     //   requestBody: {
//     //     values: [
//     //       ["Updated Title", "Tech", "AI, ML", "completed"], // your row data
//     //     ],
//     //   },
//     // });

//     const spreadsheetId = process.env.SHEET_ID;
//     const sheetName = "Sheet1";
//     const rowNumber = 3; // for example, delete row 5

//     // First, get sheetId (required for batchUpdate)
//     const sheetMeta = await sheets.spreadsheets.get({ spreadsheetId });
//     const sheet = sheetMeta.data.sheets.find(
//       (s) => s.properties.title === sheetName
//     );
//     const sheetId = sheet.properties.sheetId;

//     // Now delete that row
//     // sheets.spreadsheets.batchUpdate({
//     //       spreadsheetId,
//     //       resource: {
//     //           requests: [
//     //               {
//     //                   deleteDimension: {
//     //                       range: {
//     //                           sheetId,
//     //                           dimension: "ROWS",
//     //                           startIndex: rowNumber - 1, // 0-based index
//     //                           endIndex: rowNumber, // exclusive
//     //                       },
//     //                   },
//     //               },
//     //           ],
//     //       },
//     //   });

//     console.log(`✅ Deleted row ${rowNumber} successfully`);

//     const dataGsheet2 = await sheets.spreadsheets.values.get({
//       spreadsheetId: process.env.SHEET_ID,
//       range: "Sheet1!3:3",
//     });
//     console.log(dataGsheet2.data.values[0]);
//   } catch (error) {
//     console.log("Error occured: ", error);
//   }
// });

module.exports = router;
