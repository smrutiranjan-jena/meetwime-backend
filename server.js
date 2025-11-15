const express = require('express')
const dotenv = require('dotenv')
const authenticateUser = require('./middleware/authenticateUser.js')
const cors = require('cors')
const cookieParser = require('cookie-parser')
const configureDB = require('./config/configureDB.js')
const userController = require('./controllers/userController.js')
const app = express()
dotenv.config()

configureDB()
app.use(express.json())
app.use(cookieParser());
// app.use(cors())
app.use(cors({
    // origin: 'http://localhost:3000', // your frontend
    origin: 'http://localhost:5173', // your frontend
    credentials: true,               // 👈 allow sending cookies
}));

app.post("/register", userController.register);
app.post("/login", userController.login);
app.post("/google-login", userController.googleLogin);
app.get("/refresh-token", userController.refreshToken)


app.patch("/update/:id", authenticateUser, userController.updateProfile);
app.post("/follow-request", authenticateUser, userController.sendFollowRequest);
app.post("/unfollow", authenticateUser, userController.unFollow)
app.post("/accept-follow-request", authenticateUser, userController.acceptFollowRequest);
app.post("/reject-follow-request", authenticateUser, userController.rejectFollowRequest);
app.get("/get-all-followers", authenticateUser, userController.getFollowers);
app.get("/get-all-follow-requests", authenticateUser, userController.getFollowRequests);
app.get("/get-all-following", authenticateUser, userController.getFollowing);
app.get("/all-users", authenticateUser, userController.getAllUsers);
app.get("/get-user-details/:userId", authenticateUser, userController.getUserDetils);

app.listen(process.env.PORT, () => {
    console.log('server is listening on port-->', process.env.PORT)
})