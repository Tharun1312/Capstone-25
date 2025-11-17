require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bodyParser = require("body-parser");
const jwt = require("jsonwebtoken");
const db = require("./db");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const pdf = require("pdf-parse/lib/pdf-parse.js");

const app = express();

app.use(cors());
app.use(express.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static("public"));
app.use("/uploads", express.static("uploads")); // serve uploaded files

const JWT_SECRET = process.env.JWT_SECRET || "default_secret_key";

// --------------------------------------------------------------------
// CREATE UPLOAD DIRECTORIES IF MISSING
// --------------------------------------------------------------------
const createDir = (p) => {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
};

createDir("uploads");
createDir("uploads/images");
createDir("uploads/documents");
createDir("uploads/idproofs");

// --------------------------------------------------------------------
// MULTER CONFIG FOR IMAGES (STEP 2)
// --------------------------------------------------------------------
const imageStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/images"),
  filename: (req, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, unique + "-" + file.originalname.replace(/\s+/g, "_"));
  }
});
const uploadImages = multer({ storage: imageStorage });

// --------------------------------------------------------------------
// MULTER CONFIG FOR DOCUMENTS (STEP 3)
// --------------------------------------------------------------------
const documentStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    if (file.fieldname === "property_document") cb(null, "uploads/documents");
    else cb(null, "uploads/idproofs");
  },
  filename: function (req, file, cb) {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, unique + "-" + file.originalname.replace(/\s+/g, "_"));
  }
});
const uploadDocs = multer({ storage: documentStorage });

// --------------------------------------------------------------------
// AUTH MIDDLEWARE
// --------------------------------------------------------------------
function verifyToken(req, res, next) {
  const header = req.headers["authorization"];
  if (!header) return res.status(401).json({ success: false, error: "No token" });

  const token = header.startsWith("Bearer ") ? header.slice(7) : header;

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ success: false, error: "Invalid token" });
    req.user = decoded; // { id, name, email }
    next();
  });
}

// --------------------------------------------------------------------
// REGISTER
// --------------------------------------------------------------------
app.post("/register", (req, res) => {
  const { name, email, password } = req.body;

  db.query("SELECT * FROM users WHERE email=?", [email], (err, result) => {
    if (result.length > 0) {
      return res.json({ success: false, error: "Email already exists" });
    }

    db.query("INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
      [name, email, password],
      (err2) => {
        if (err2) return res.json({ success: false, error: "DB error" });
        res.json({ success: true });
      });
  });
});

// --------------------------------------------------------------------
// LOGIN
// --------------------------------------------------------------------
app.post("/login", (req, res) => {
  const { email, password } = req.body;

  db.query("SELECT * FROM users WHERE email=? AND password=?", [email, password], (err, result) => {
    if (result.length === 0)
      return res.json({ success: false, error: "Invalid credentials" });

    const user = result[0];
    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      success: true,
      token,
      user: user.name,
      userId: user.id
    });
  });
});

// --------------------------------------------------------------------
// STEP 1: BASIC PROPERTY INFO
// --------------------------------------------------------------------
app.post("/property/step1", verifyToken, (req, res) => {
  const {
    title,
    type,
    price,
    property_tax,
    hoa_fees,
    location_link,
    location,
    landmark,
    city,
    state,
    phone,
    description,
    survey_number
  } = req.body;

  // Validate required fields
  if (!title || !type || !price || !city || !state || !phone || !survey_number) {
    return res.json({ success: false, error: "Missing required fields" });
  }

  // Normalize phone → +91XXXXXXXXXX
  let num = phone.replace(/\D/g, "");
  if (num.length === 11 && num.startsWith("0")) num = num.slice(1);
  if (num.length === 12 && num.startsWith("91")) num = num.slice(2);
  if (num.length !== 10) {
    return res.json({ success: false, error: "Phone must be 10 digits" });
  }
  const phoneFormatted = "+91" + num;

  const sql = `
    INSERT INTO properties 
    (title, type, price, property_tax, hoa_fees, location_link, location, landmark,
     city, state, description, survey_number, created_by, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
  `;

  db.query(sql, [
    title, type, price, property_tax, hoa_fees,
    location_link, location, landmark,
    city, state, description, survey_number,
    req.user.id
  ],
    (err, result) => {
      if (err) {
        console.log("STEP1 ERROR:", err);
        return res.json({ success: false, error: "DB error" });
      }

      res.json({
        success: true,
        propertyId: result.insertId
      });
    });
});

// --------------------------------------------------------------------
// STEP 2: UPLOAD IMAGES
// --------------------------------------------------------------------
app.post("/property/upload-images", verifyToken, uploadImages.array("images", 10), (req, res) => {
  const propertyId = req.body.propertyId;
  if (!propertyId) return res.json({ success: false, error: "Property ID missing" });

  const images = req.files.map(f => "/uploads/images/" + f.filename);

  // Fetch existing images (if any)
  db.query("SELECT property_images FROM properties WHERE id=?", [propertyId], (err, result) => {
    let existing = [];
    if (result[0]?.property_images) {
      try { existing = JSON.parse(result[0].property_images); } catch { existing = []; }
    }

    const updated = [...existing, ...images];

    db.query("UPDATE properties SET property_images=? WHERE id=?",
      [JSON.stringify(updated), propertyId],
      (err2) => {
        if (err2) return res.json({ success: false, error: "Upload failed" });

        res.json({
          success: true,
          images: updated
        });
      });
  });
});

// --------------------------------------------------------------------
// STEP 3: UPLOAD PDF + ID PROOF + VERIFY SURVEY NUMBER
// --------------------------------------------------------------------
app.post("/property/upload-docs", verifyToken,
  uploadDocs.fields([
    { name: "property_document", maxCount: 1 },
    { name: "id_proof", maxCount: 1 }
  ]),
  async (req, res) => {

    const propertyId = req.body.propertyId;
    if (!propertyId) return res.json({ success: false, error: "Property ID missing" });

    const docFile = req.files.property_document?.[0];
    const idFile = req.files.id_proof?.[0];

    if (!docFile || !idFile)
      return res.json({ success: false, error: "Both PDF & ID proof required" });

    // Get expected survey number
    db.query("SELECT survey_number FROM properties WHERE id=?", [propertyId], async (err, result) => {
      if (err || result.length === 0)
        return res.json({ success: false, error: "Property not found" });

      const expected = result[0].survey_number.trim().toLowerCase();

      try {
        const buffer = fs.readFileSync(docFile.path);
        const pdfData = await pdf(buffer);
        const text = pdfData.text.toLowerCase();

        const match = text.includes(expected);

        if (!match) {
          fs.unlinkSync(docFile.path);
          fs.unlinkSync(idFile.path);
          return res.json({
            success: false,
            error: "Survey number does not match the uploaded document"
          });
        }

        // Verified → Save file paths
        const docPath = "/uploads/documents/" + docFile.filename;
        const idPath = "/uploads/idproofs/" + idFile.filename;

        const update = `
          UPDATE properties 
          SET document_file=?, id_proof=?, status='available'
          WHERE id=?
        `;

        db.query(update, [docPath, idPath, propertyId], (err2) => {
          if (err2) return res.json({ success: false, error: "DB update failed" });

          res.json({
            success: true,
            message: "Documents uploaded & survey number verified"
          });
        });

      } catch (error) {
        console.log("PDF Parse Error:", error);
        return res.json({ success: false, error: "Failed to read PDF" });
      }
    });
  });

// --------------------------------------------------------------------
// GET AVAILABLE PROPERTIES (show on index)
// --------------------------------------------------------------------
app.get("/properties", (req, res) => {
  db.query("SELECT * FROM properties WHERE status='available' ORDER BY id DESC",
    (err, result) => {
      if (err) return res.json([]);
      res.json(result);
    });
});

// --------------------------------------------------------------------
// BUY PROPERTY
// --------------------------------------------------------------------
app.post("/buy-property/:id", verifyToken, (req, res) => {
  db.query("UPDATE properties SET status='sold' WHERE id=?", [req.params.id], (err) => {
    if (err) return res.json({ success: false, error: "Cannot buy property" });
    res.json({ success: true });
  });
});

// --------------------------------------------------------------------
// START SERVER
// --------------------------------------------------------------------
const PORT = 5000;
app.listen(PORT, () => console.log(`🚀 Server running at http://localhost:${PORT}`));
