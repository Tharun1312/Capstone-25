const express = require("express");
const router = express.Router();
const db = require("../db");

// ADD PROPERTY ROUTE
router.post("/add-property", (req, res) => {
  const { title, type, price, location, city, state, description, image, created_by } = req.body;

  const query = `
    INSERT INTO properties 
    (title, type, price, location, city, state, description, image, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  db.query(
    query,
    [title, type, price, location, city, state, description, image, created_by],
    (err, result) => {
      if (err) {
        console.log("Add property error:", err);
        return res.json({ success: false, error: "Server error" });
      }

      res.json({ success: true, message: "Property added successfully" });
    }
  );
});

module.exports = router;
