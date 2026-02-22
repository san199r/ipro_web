require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bodyParser = require("body-parser");
const { Pool } = require("pg");
const path = require("path");
const multer = require("multer");
const csv = require("csv-parser");
const fs = require("fs");
const ExcelJS = require("exceljs");

const app = express();

// ================= MIDDLEWARE =================
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname), { index: false }));

// ================= DATABASE =================
const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
});

// ================= LOGIN STATES =================
let adminLoggedIn = false;
let leadLoggedIn = false;

// ================= DEFAULT ROUTE =================
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "home.html"));
});

// ================= LOGIN =================

// Lead Login
app.post("/api/lead/login", (req, res) => {
    const { username, password } = req.body;

    if (username === "leaduser" && password === "lead123") {
        leadLoggedIn = true;
        return res.json({ message: "Lead Login Successful" });
    }

    res.status(401).json({ error: "Invalid Lead Credentials" });
});

// Admin Login
app.post("/api/admin/login", (req, res) => {
    const { username, password } = req.body;

    if (username === "admin" && password === "admin123") {
        adminLoggedIn = true;
        return res.json({ message: "Admin Login Successful" });
    }

    res.status(401).json({ error: "Invalid Admin Credentials" });
});

app.get("/api/admin/logout", (req, res) => {
    adminLoggedIn = false;
    res.json({ message: "Logged out" });
});

// ================= HELPERS =================

function generateAssignId() {
    return "A-" + Date.now().toString(36).toUpperCase();
}

function formatDate(input) {
    if (!input || input.trim() === "") return null;
    const parsed = new Date(input);
    return !isNaN(parsed) ? parsed.toISOString().split("T")[0] : null;
}

function safeNumber(value) {
    if (!value || value.trim() === "") return null;
    const num = Number(value);
    return isNaN(num) ? null : num;
}

// ================= INSERT MANUAL LEAD =================
app.post("/api/leads", async (req, res) => {

    if (!leadLoggedIn) {
        return res.status(403).json({ error: "Lead Login Required" });
    }

    const data = req.body;

    try {
        await pool.query(`
            INSERT INTO leads (
                assign_id, customer_name, address, city, state,
                county, zipcode, interest_in, affilate_source, enquiry_date,
                email, phone, list_type, time_zone, cus_state,
                referrel_name, services_requested, affiliate_name,
                customer_id, cus_profession, additional_note,
                follow_up_date, website_link, profile_url,
                remainder, added_date, lead_status,
                priority, customer_status, order_amount,
                order_date, frequency,
                action_status, followup, admin_notes
            )
            VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
                $11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
                $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,
                $31,$32,$33,$34,$35
            )
        `, [
            generateAssignId(),
            data.Customer_Name,
            data.Address,
            data.City,
            data.State,
            data.County,
            data.Zipcode,
            data.Interest_In,
            data.Affilate_Source,
            formatDate(data.Enquiry_Date),
            data.Email,
            data.Phone,
            data.List_Type,
            data.Time_Zone,
            data.Cus_State,
            data.Referrel_Name,
            data.Services_Requested,
            data.Affiliate_Name,
            data.Customer_ID,
            data.Cus_Profession,
            data.Additional_Note,
            formatDate(data.Follow_Up_Date),
            data.Website_Link,
            data.Profile_Url,
            data.Remainder,
            new Date(),
            "Pending",
            data.Priority,
            data.Customer_Status,
            safeNumber(data.Order_Amount),
            formatDate(data.Order_Date),
            data.Frequency,
            "Pending",
            null,
            null
        ]);

        res.json({ message: "Lead Submitted Successfully (Pending)" });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Insert Failed" });
    }
});

// ================= CSV BULK UPLOAD =================
const upload = multer({ dest: "uploads/" });

app.post("/api/upload-csv", upload.single("file"), async (req, res) => {

    if (!leadLoggedIn) {
        return res.status(403).json({ error: "Lead Login Required" });
    }

    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    const results = [];

    fs.createReadStream(req.file.path)
        .pipe(csv())
        .on("data", (data) => results.push(data))
        .on("end", async () => {
            try {
                for (const row of results) {
                    await pool.query(`
                        INSERT INTO leads (
                            assign_id, customer_name, email, priority,
                            added_date, lead_status, action_status
                        )
                        VALUES ($1,$2,$3,$4,$5,$6,$7)
                    `, [
                        generateAssignId(),
                        row.Customer_Name,
                        row.Email,
                        row.Priority,
                        new Date(),
                        "Pending",
                        "Pending"
                    ]);
                }

                fs.unlinkSync(req.file.path);
                res.json({ message: `${results.length} records inserted` });

            } catch (error) {
                console.error(error);
                res.status(500).json({ error: "Bulk Insert Failed" });
            }
        });
});

// ================= ADMIN VIEW =================
app.get("/api/leads", async (req, res) => {

    if (!adminLoggedIn) {
        return res.status(403).json({ error: "Admin Login Required" });
    }

    try {
        const result = await pool.query(`
            SELECT *
            FROM leads
            ORDER BY 
                CASE priority
                    WHEN 'High' THEN 1
                    WHEN 'Medium' THEN 2
                    WHEN 'Low' THEN 3
                    ELSE 4
                END,
                id DESC
        `);

        res.json(result.rows);

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Fetch Failed" });
    }
});

// ================= START SERVER =================
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});