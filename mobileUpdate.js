const fs = require("fs");
const csv = require("csv-parser");
const axios = require("axios");

/* ================== CONFIG ================== */

const PB_URL = "https://corporatorelectionnew.onrender.com";
const COLLECTION = "corporatorElectionData";

const EMAIL = "voteforindia2024@gmail.com";
const PASSWORD = "voteforindia20092024";

const CSV_FILE = "./updatedFile.csv";

/* ================== AUTH ================== */

async function getToken() {
  const res = await axios.post(
    `${PB_URL}/api/collections/_superusers/auth-with-password`,
    {
      identity: EMAIL,
      password: PASSWORD,
    }
  );
  return res.data.token;
}

/* ================== MAIN ================== */

async function updateFromCSV() {
  const token = await getToken();
  const rows = [];

  fs.createReadStream(CSV_FILE, { encoding: "utf8" })
    .pipe(
      csv({
        // remove BOM + trim spaces in headers
        mapHeaders: ({ header }) =>
          header.replace(/^\uFEFF/, "").trim(),
      })
    )
    .on("data", (row) => rows.push(row))
    .on("end", async () => {
      console.log("CSV Headers:", Object.keys(rows[0] || {}));
      console.log("Total CSV Rows:", rows.length);

      let updated = 0;
      let notFound = 0;
      let failed = 0;

      for (const row of rows) {
        try {
          /* ========== FIND RECORD BY CARD NO ========== */

          const cardid = row.cardno?.toString().trim();
          if (!cardid) continue;

          const searchRes = await axios.get(
            `${PB_URL}/api/collections/${COLLECTION}/records`,
            {
              headers: { Authorization: `Bearer ${token}` },
              params: {
                page: 1,
                perPage: 1,
                filter: `cardno="${cardid}"`,
              },
            }
          );

          if (!searchRes.data.items.length) {
            notFound++;
            console.log("⚠ Not found:", cardid);
            continue;
          }

          const record = searchRes.data.items[0];

          /* ========== BUILD UPDATE PAYLOAD ========== */

          const updatePayload = {};

          // ✅ Text fields (safe)
        //   if (row.Apartment_Building_Chawl_Name?.trim()) {
        //     updatePayload.Apartment_Building_Chawl_Name =
        //       row.Apartment_Building_Chawl_Name.trim();
        //   }

        //   if (row.Area?.trim()) {
        //     updatePayload.Area = row.Area.trim();
        //   }

          // 🔥 NEW RULE FOR pd_receiving_date_no_1
          // CSV empty  -> do nothing
          // CSV number -> replace DB value
          const csvPdRaw = row.pd_receiving_date_no_1;

          if (
            csvPdRaw !== undefined &&
            csvPdRaw !== null &&
            csvPdRaw.toString().trim() !== ""
          ) {
            const csvPd = Number(csvPdRaw);
            if (!Number.isNaN(csvPd)) {
              updatePayload.pd_receiving_date_no_1 = csvPd;
            }
          }

          // 🛑 Nothing to update
          if (Object.keys(updatePayload).length === 0) {
            continue;
          }

          /* ========== PATCH RECORD ========== */

          await axios.patch(
            `${PB_URL}/api/collections/${COLLECTION}/records/${record.id}`,
            updatePayload,
            {
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
            }
          );

          updated++;

          if (updated % 100 === 0) {
            console.log(`✔ Updated ${updated}`);
          }
        } catch (err) {
          failed++;
          console.error(
            "❌ Failed:",
            row.cardno,
            err.response?.data || err.message
          );
        }
      }

      /* ========== SUMMARY ========== */

      console.log("\n✅ UPDATE FINISHED");
      console.log("✔ Updated:", updated);
      console.log("⚠ Not found:", notFound);
      console.log("❌ Failed:", failed);
    });
}

updateFromCSV();
