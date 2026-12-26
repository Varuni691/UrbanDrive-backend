
const { ObjectId } = require("mongodb");
const auth = require("../middleware/authMiddleware");
const admin = require("../middleware/adminMiddleware");

// FIXED SERVICE PRICES
const SERVICE_PRICES = {
  "General Service": 2000,
  "Oil Change": 1000,
  "Brake Service": 1500,
  "Engine Diagnostics": 800,
  "AC Service": 1200,
  "Wheel Alignment": 700,
};

// GET TODAY'S DATE IN INDIA
const getTodayDate = () => {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
};

// VALIDATE DATE FORMAT AND ACTUAL CALENDAR DATE
const isValidBookingDate = (date) => {
  if (typeof date !== "string") return false;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const parsedDate = new Date(`${date}T00:00:00.000Z`);

  if (Number.isNaN(parsedDate.getTime())) {
    return false;
  }

  return parsedDate.toISOString().slice(0, 10) === date;
};

module.exports = (db) => {
  const router = require("express").Router();

  // USER - CREATE BOOKING
  router.post("/", auth, async (req, res) => {
    try {
      const { vehicleId, serviceType, bookingDate, description } = req.body;

      // CHECK REQUIRED FIELDS
      if (!vehicleId || !serviceType || !bookingDate) {
        return res.status(400).json({
          message: "Please provide vehicle, service and booking date.",
        });
      }

      // VALIDATE VEHICLE ID
      if (!ObjectId.isValid(vehicleId)) {
        return res.status(400).json({
          message: "Invalid vehicle ID.",
        });
      }

      // VALIDATE SERVICE
      if (
        typeof serviceType !== "string" ||
        !Object.prototype.hasOwnProperty.call(SERVICE_PRICES, serviceType)
      ) {
        return res.status(400).json({
          message: "Invalid service selected.",
        });
      }

      // VALIDATE BOOKING DATE
      if (!isValidBookingDate(bookingDate)) {
        return res.status(400).json({
          message: "Please provide a valid booking date.",
        });
      }

      if (bookingDate < getTodayDate()) {
        return res.status(400).json({
          message: "Booking date cannot be in the past.",
        });
      }

      // VALIDATE DESCRIPTION
      const cleanDescription = description === undefined ? "" : description;

      if (typeof cleanDescription !== "string") {
        return res.status(400).json({
          message: "Description must be text.",
        });
      }

      if (cleanDescription.trim().length > 500) {
        return res.status(400).json({
          message: "Description cannot exceed 500 characters.",
        });
      }

      // CHECK THAT VEHICLE EXISTS AND BELONGS TO LOGGED-IN USER
      const vehicle = await db.collection("vehicles").findOne({
        _id: new ObjectId(vehicleId),
        userId: req.user.id,
      });

      if (!vehicle) {
        return res.status(403).json({
          message: "Vehicle not found or you do not have permission to book it.",
        });
      }

      // CALCULATE PRICE ON BACKEND
      const amount = SERVICE_PRICES[serviceType];

      // CREATE BOOKING
      const bookingData = {
        vehicleId,
        serviceType,
        bookingDate,
        description: cleanDescription.trim(),
        userId: req.user.id,
        paymentStatus: "Pending",
        amount,
        paymentMode: "Offline",
        createdAt: new Date(),
      };

      const result = await db.collection("bookings").insertOne(bookingData);

      const booking = await db.collection("bookings").findOne({
        _id: result.insertedId,
      });

      res.status(201).json(booking);
    } catch (err) {
      console.error("Create booking error:", err);
      res.status(500).json({
        message: "Failed to create booking",
      });
    }
  });

  // USER - GET OWN BOOKINGS
  router.get("/my", auth, async (req, res) => {
    try {
      const bookings = await db
        .collection("bookings")
        .find({ userId: req.user.id })
        .toArray();

      res.json(bookings);
    } catch (err) {
      console.error("Fetch my bookings error:", err);
      res.status(500).json({
        message: "Failed to fetch bookings",
      });
    }
  });

  // ADMIN - GET ALL BOOKINGS WITH CUSTOMER AND VEHICLE DETAILS
  router.get("/", auth, admin, async (req, res) => {
    try {
      const bookings = await db.collection("bookings").find({}).toArray();
      const users = await db.collection("users").find({}).toArray();
      const vehicles = await db.collection("vehicles").find({}).toArray();

      const userMap = new Map(
        users.map((user) => [user._id.toString(), user])
      );

      const vehicleMap = new Map(
        vehicles.map((vehicle) => [vehicle._id.toString(), vehicle])
      );

      const bookingsWithDetails = bookings.map((booking) => {
        const owner = userMap.get(String(booking.userId));
        const vehicle = vehicleMap.get(String(booking.vehicleId));

        return {
          ...booking,
          customerName: owner?.name || "Unknown",
          customerEmail: owner?.email || "Unknown",
          vehicleName: vehicle
            ? [
                vehicle.make || vehicle.brand || "",
                vehicle.model || vehicle.vehicleModel || "",
              ]
                .filter(Boolean)
                .join(" ") ||
              vehicle.name ||
              vehicle.vehicleName ||
              "Not provided"
            : "Vehicle not found",
          registrationNumber: vehicle
            ? vehicle.registrationNumber ||
              vehicle.registrationNo ||
              vehicle.number ||
              vehicle.vehicleNumber ||
              "Not provided"
            : "Not available",
        };
      });

      res.json(bookingsWithDetails);
    } catch (err) {
      console.error("Fetch all bookings error:", err);
      res.status(500).json({
        message: "Failed to fetch bookings",
      });
    }
  });

  // ADMIN - UPDATE PAYMENT STATUS
  router.patch("/payment/:id", auth, admin, async (req, res) => {
    try {
      const { status } = req.body;
      const allowedStatuses = ["Pending", "Paid", "Failed"];

      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          message: "Invalid payment status",
        });
      }

      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          message: "Invalid booking ID",
        });
      }

      const bookingId = new ObjectId(req.params.id);

      const result = await db.collection("bookings").updateOne(
        { _id: bookingId },
        { $set: { paymentStatus: status } }
      );

      if (result.matchedCount === 0) {
        return res.status(404).json({
          message: "Booking not found",
        });
      }

      const updatedBooking = await db.collection("bookings").findOne({
        _id: bookingId,
      });

      res.json(updatedBooking);
    } catch (err) {
      console.error("Update payment error:", err);
      res.status(500).json({
        message: "Failed to update payment",
      });
    }
  });

  return router;
};
