// routes/login.js
const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../db");

// JWT secret
const JWT_SECRET = process.env.JWT_SECRET || "super_secret_key_change_later";

router.post("/", (req, res) => {
  const { email, password } = req.body;

  if (!email || !password)
    return res.status(400).json({ success: false, error: "Both fields required" });

  // Check user
  db.query("SELECT * FROM users WHERE email = ?", [email], async (err, result) => {
    if (err) return res.status(500).json({ success: false, error: "Database error" });

    if (result.length === 0)
      return res.status(401).json({ success: false, error: "Invalid credentials" });

    const user = result[0];

    const match = await bcrypt.compare(password, user.password);
    if (!match)
      return res.status(401).json({ success: false, error: "Invalid credentials" });

    // Generate JWT token
    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email },
      JWT_SECRET,
      { expiresIn: "6h" }
    );

    res.json({
      success: true,
      message: "Login successful",
      user: user.name,
      token
    });
  });
});

module.exports = router;
