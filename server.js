const express = require("express");
const cors = require("cors");
const documentRoutes = require("./routes/documentRoutes");

const port = process.env.PORT || 3000;
const app = express();

app.use(cors());
app.use(express.json({ limit: "3mb" }));
app.use(express.static("public"));
app.use("/documents", documentRoutes);

app.get("/health", function (req, res) {
    res.json({ status: "OK", message: "StudyFlow AI is running" });
});

// Upload errors (wrong format, file too large...)
app.use(function (err, req, res, next) {
    res.status(400).json({ message: err.message || "Invalid request" });
});

app.listen(port, function () {
    console.log(`StudyFlow AI: http://localhost:${port}`);
});
