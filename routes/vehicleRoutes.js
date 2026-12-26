
const { ObjectId } = require("mongodb");
const auth = require("../middleware/authMiddleware");
const admin = require("../middleware/adminMiddleware");

module.exports = (db) => {
  const router = require("express").Router();
  const vehiclesCollection = db.collection("vehicles");

  const validateVehicle = (name, type, number) => {
    if (
      typeof name !== "string" ||
      typeof type !== "string" ||
      typeof number !== "string"
    ) {
      return "Please provide valid vehicle details.";
    }

    const cleanName = name.trim();
    const cleanType = type.trim();
    const cleanNumber = number.trim().toUpperCase();

    if (cleanName.length < 2 || cleanName.length > 50) {
      return "Vehicle name must be between 2 and 50 characters.";
    }

    if (!["Car", "Bike"].includes(cleanType)) {
      return "Vehicle type must be Car or Bike.";
    }

    // Examples: TS09AB2026, KA03CD1234
    if (!/^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$/.test(cleanNumber)) {
      return "Please enter a valid registration number, e.g. TS09AB2026.";
    }

    return null;
  };

  const findDuplicateRegistration = async (number, excludeId = null) => {
    const query = {
      number: {
        $regex: `^${number}$`,
        $options: "i",
      },
    };

    if (excludeId) {
      query._id = { $ne: excludeId };
    }

    return vehiclesCollection.findOne(query);
  };

  // USER - CREATE VEHICLE
  router.post("/", auth, async (req, res) => {
    try {
      const { name, type, number } = req.body;

      const validationError = validateVehicle(name, type, number);

      if (validationError) {
        return res.status(400).json({
          message: validationError,
        });
      }

      const cleanName = name.trim();
      const cleanType = type.trim();
      const cleanNumber = number.trim().toUpperCase();

      const duplicate = await findDuplicateRegistration(cleanNumber);

      if (duplicate) {
        return res.status(409).json({
          message: "This registration number is already registered.",
        });
      }

      const vehicleData = {
        name: cleanName,
        type: cleanType,
        number: cleanNumber,
        userId: req.user.id,
        createdAt: new Date(),
      };

      const result = await vehiclesCollection.insertOne(vehicleData);

      const vehicle = await vehiclesCollection.findOne({
        _id: result.insertedId,
      });

      res.status(201).json(vehicle);
    } catch (err) {
      console.error("Create vehicle error:", err);

      res.status(500).json({
        message: "Failed to create vehicle",
      });
    }
  });

  // USER - GET OWN VEHICLES
  router.get("/my", auth, async (req, res) => {
    try {
      const vehicles = await vehiclesCollection
        .find({ userId: req.user.id })
        .toArray();

      res.json(vehicles);
    } catch (err) {
      console.error("Fetch vehicles error:", err);

      res.status(500).json({
        message: "Failed to fetch your vehicles",
      });
    }
  });

  // ADMIN - GET ALL VEHICLES WITH OWNER INFORMATION
  router.get("/", auth, admin, async (req, res) => {
    try {
      const vehicles = await vehiclesCollection.find({}).toArray();

      const users = await db
        .collection("users")
        .find({}, { projection: { name: 1, email: 1 } })
        .toArray();

      const userMap = new Map(
        users.map((user) => [user._id.toString(), user])
      );

      const vehiclesWithOwners = vehicles.map((vehicle) => {
        const owner = userMap.get(String(vehicle.userId));

        return {
          ...vehicle,
          ownerName: owner?.name || "Unknown",
          ownerEmail: owner?.email || "Unknown",
        };
      });

      res.json(vehiclesWithOwners);
    } catch (err) {
      console.error("Fetch all vehicles error:", err);

      res.status(500).json({
        message: "Failed to fetch all vehicles",
      });
    }
  });

  // USER - UPDATE OWN VEHICLE
  router.patch("/:id", auth, async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          message: "Invalid vehicle ID",
        });
      }

      const { name, type, number } = req.body;

      const validationError = validateVehicle(name, type, number);

      if (validationError) {
        return res.status(400).json({
          message: validationError,
        });
      }

      const vehicleId = new ObjectId(req.params.id);

      const cleanName = name.trim();
      const cleanType = type.trim();
      const cleanNumber = number.trim().toUpperCase();

      // Confirm vehicle belongs to logged-in user
      const existingVehicle = await vehiclesCollection.findOne({
        _id: vehicleId,
        userId: req.user.id,
      });

      if (!existingVehicle) {
        return res.status(404).json({
          message: "Vehicle not found or you are not authorized.",
        });
      }

      const duplicate = await findDuplicateRegistration(
        cleanNumber,
        vehicleId
      );

      if (duplicate) {
        return res.status(409).json({
          message: "This registration number is already registered.",
        });
      }

      await vehiclesCollection.updateOne(
        {
          _id: vehicleId,
          userId: req.user.id,
        },
        {
          $set: {
            name: cleanName,
            type: cleanType,
            number: cleanNumber,
          },
        }
      );

      const updatedVehicle = await vehiclesCollection.findOne({
        _id: vehicleId,
        userId: req.user.id,
      });

      res.json(updatedVehicle);
    } catch (err) {
      console.error("Update vehicle error:", err);

      res.status(500).json({
        message: "Failed to update vehicle",
      });
    }
  });

  // USER - DELETE OWN VEHICLE
  router.delete("/:id", auth, async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          message: "Invalid vehicle ID",
        });
      }

      const result = await vehiclesCollection.deleteOne({
        _id: new ObjectId(req.params.id),
        userId: req.user.id,
      });

      if (result.deletedCount === 0) {
        return res.status(404).json({
          message: "Vehicle not found or you are not authorized",
        });
      }

      res.json({
        message: "Vehicle deleted successfully",
      });
    } catch (err) {
      console.error("Delete vehicle error:", err);

      res.status(500).json({
        message: "Failed to delete vehicle",
      });
    }
  });

  return router;
};
