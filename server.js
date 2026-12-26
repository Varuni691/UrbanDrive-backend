const express = require("express");
const cors = require("cors");
const { MongoClient } = require("mongodb");
require("dotenv").config();

const bookingRoutesFactory = require("./routes/bookingRoutes");
const vehicleRoutesFactory = require("./routes/vehicleRoutes");
const userRoutesFactory = require("./routes/userRoutes");

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Check MONGO_URI
const mongoUri = process.env.MONGO_URI;
if (!mongoUri) {
  console.error("Error: MONGO_URI is not defined in .env");
  process.exit(1);
}

const client = new MongoClient(mongoUri);
const dbName = "vehicleservice";

async function startServer() {
  try {
    await client.connect();
    console.log("Connected to MongoDB");

    const db = client.db(dbName);

    // Correct API route prefixes
    app.use("/api/bookings", bookingRoutesFactory(db));
    app.use("/api/vehicles", vehicleRoutesFactory(db));
    app.use("/api/auth", userRoutesFactory(db)); // register/login/me

    // Global error handling
    app.use((err, req, res, next) => {
      console.error(err.stack);
      res.status(500).json({ message: "Something went wrong!" });
    });

    const PORT = process.env.PORT || 5000;
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to connect to MongoDB:", err);
    process.exit(1);
  }
}

startServer();
