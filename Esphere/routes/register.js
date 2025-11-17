// routes/register.js
const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("../db");
const router = express.Router();

router.post("/", async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password)
    return res.status(400).json({ success: false, error: "All fields required" });

  // Check if email exists
  db.query("SELECT id FROM users WHERE email = ?", [email], async (err, result) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ success: false, error: "Database error" });
    }

    if (result.length > 0)
      return res.status(409).json({ success: false, error: "Email already registered" });

    // Hash password
    const hashed = await bcrypt.hash(password, 10);

    // Insert new user
    db.query(
      "INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
      [name, email, hashed],
      (err2, result2) => {
        if (err2) {
          console.error(err2);
          return res.status(500).json({ success: false, error: "Database error" });
        }

        res.json({
          success: true,
          message: "Registration successful",
          userId: result2.insertId
        });
      }
    );
  });
});

module.exports = router;
