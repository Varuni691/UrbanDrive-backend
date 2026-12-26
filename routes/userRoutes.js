
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { ObjectId } = require("mongodb");

const auth = require("../middleware/authMiddleware");
const admin = require("../middleware/adminMiddleware");

module.exports = (db) => {
  const router = require("express").Router();
  const usersCollection = db.collection("users");

  const isValidEmail = (email) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  };

  // REGISTER
  router.post("/register", async (req, res) => {
    try {
      const { name, email, password } = req.body;

      if (
        typeof name !== "string" ||
        typeof email !== "string" ||
        typeof password !== "string"
      ) {
        return res.status(400).json({
          message: "Please provide valid registration details.",
        });
      }

      const cleanName = name.trim();
      const cleanEmail = email.trim().toLowerCase();

      if (cleanName.length < 2 || cleanName.length > 50) {
        return res.status(400).json({
          message: "Name must be between 2 and 50 characters.",
        });
      }

      if (!isValidEmail(cleanEmail)) {
        return res.status(400).json({
          message: "Please enter a valid email address.",
        });
      }

      if (password.length < 8 || password.length > 72) {
        return res.status(400).json({
          message: "Password must contain between 8 and 72 characters.",
        });
      }

      const existingUser = await usersCollection.findOne({
        email: cleanEmail,
      });

      if (existingUser) {
        return res.status(409).json({
          message: "Email already exists. Please use another email.",
        });
      }

      const hashedPassword = await bcrypt.hash(password, 10);

      const result = await usersCollection.insertOne({
        name: cleanName,
        email: cleanEmail,
        password: hashedPassword,
        role: "user",
        createdAt: new Date(),
      });

      const user = await usersCollection.findOne(
        { _id: result.insertedId },
        { projection: { password: 0 } }
      );

      res.status(201).json(user);
    } catch (err) {
      console.error("Register error:", err);

      if (err.code === 11000) {
        return res.status(409).json({
          message: "Email already exists.",
        });
      }

      res.status(500).json({
        message: "Failed to register",
      });
    }
  });

  // LOGIN
  router.post("/login", async (req, res) => {
    try {
      const { email, password } = req.body;

      if (
        typeof email !== "string" ||
        typeof password !== "string" ||
        !email.trim() ||
        !password
      ) {
        return res.status(400).json({
          message: "Email and password are required.",
        });
      }

      const cleanEmail = email.trim().toLowerCase();

      const user = await usersCollection.findOne({
        email: cleanEmail,
      });

      if (!user) {
        return res.status(400).json({
          message: "Invalid credentials",
        });
      }

      const isValid = await bcrypt.compare(password, user.password);

      if (!isValid) {
        return res.status(400).json({
          message: "Invalid credentials",
        });
      }

      if (!process.env.JWT_SECRET) {
        console.error("JWT_SECRET missing!");

        return res.status(500).json({
          message: "Server error",
        });
      }

      const token = jwt.sign(
        {
          id: user._id.toString(),
          email: user.email,
          role: user.role,
        },
        process.env.JWT_SECRET,
        { expiresIn: "2d" }
      );

      res.json({ token });
    } catch (err) {
      console.error("Login error:", err);

      res.status(500).json({
        message: "Failed to login",
      });
    }
  });

  // GET CURRENT USER
  router.get("/me", auth, async (req, res) => {
    try {
      if (!ObjectId.isValid(req.user.id)) {
        return res.status(401).json({
          message: "Invalid user token",
        });
      }

      const user = await usersCollection.findOne(
        { _id: new ObjectId(req.user.id) },
        { projection: { password: 0 } }
      );

      if (!user) {
        return res.status(404).json({
          message: "User not found",
        });
      }

      res.json(user);
    } catch (err) {
      console.error("Fetch profile error:", err);

      res.status(500).json({
        message: "Failed to fetch profile",
      });
    }
  });

  // ADMIN - GET ALL USERS
  router.get("/all-users", auth, admin, async (req, res) => {
    try {
      const users = await usersCollection
        .find({}, { projection: { password: 0 } })
        .toArray();

      res.json(users);
    } catch (err) {
      console.error("All users fetch error:", err);

      res.status(500).json({
        message: "Failed to fetch users",
      });
    }
  });

  // ADMIN - GET USER BY ID
  router.get("/user/:id", auth, admin, async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          message: "Invalid user ID",
        });
      }

      const user = await usersCollection.findOne(
        { _id: new ObjectId(req.params.id) },
        { projection: { password: 0 } }
      );

      if (!user) {
        return res.status(404).json({
          message: "User not found",
        });
      }

      res.json(user);
    } catch (err) {
      console.error("User fetch error:", err);

      res.status(500).json({
        message: "Failed to fetch user",
      });
    }
  });

  return router;
};
