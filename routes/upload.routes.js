import express from "express";
import upload from "../middlewares/upload.js";

const router = express.Router();

router.post("/", upload.single("image"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "No image uploaded" });
  }
  res.status(201).json({
    message: "Image uploaded",
    url: req.file.path,        
    public_id: req.file.filename, 
  });
});

export default router;