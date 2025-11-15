const jwt = require('jsonwebtoken')
const User = require('../models/userModel.js')

const authenticateUser = async (req, res, next) => {
  try {
    // Directly get token from headers
    // let token = req.headers.authorization?.split(" ")[1]; ---> if Bearer
    const token = req.headers.authorization || req.headers.token;

    if (!token) {
      return res.status(401).json({ message: "No token provided" });
    }

    // Verify the token
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);

    // Find user from decoded token
    const user = await User.findById(decoded.id).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Attach user to req object
    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ message: "Invalid or expired token" });
  }
};

module.exports = authenticateUser;
