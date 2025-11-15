const User = require('../models/userModel')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const generateToken = require('../utils/generateTokens')
const { OAuth2Client } = require('google-auth-library')
const crypto = require("crypto");
const userController = {}
const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

userController.register = async (req, res) => {
    const { name, email, password, avatar } = req.body

    const existingUser = await User.findOne({ email })
    if (existingUser) return res.status(400).json({ message: "User already registerd" })

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    const user = new User({
        name,
        email,
        password: hashedPassword,
        avatar
    });
    await user.save();
    res.status(200).json({ message: 'Resisted successfully' })

}

userController.login = async (req, res) => {
    const { email, password } = req.body
    try {
        const user = await User.findOne({ email })
        if (!user) return res.status(400).json({ message: 'Invalid email or password' })

        const isMatch = await bcrypt.compare(password, user.password)
        if (!isMatch) return res.status(400).json({ message: "Invalid email or password" });

        const { accessToken, refreshToken } = generateToken(user)

        res.cookie("refreshToken", refreshToken, {
            httpOnly: true,
            path: "/refresh-token",
            maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
            // sameSite: "strict",
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production"
        })

        const userData = user.toObject();
        delete userData.password;

        res.status(200).json({
            message: "Login successful",
            user: userData,
            accessToken
        });
    } catch (error) {
        res.status(500).json({ message: "Server error" });
    }
}

// Google login
userController.googleLogin = async (req, res) => {
    try {
        const { idToken } = req.body;

        if (!idToken) {
            return res.status(400).json({ message: "ID token is required" });
        }

        // Verify the Google token
        const ticket = await client.verifyIdToken({
            idToken,
            audience: process.env.GOOGLE_CLIENT_ID
        });

        const payload = ticket.getPayload();
        const email = payload.email;
        const name = payload.name;
        const picture = payload.picture;

        // Check if user already exists
        let user = await User.findOne({ email });

        // If no user, create new one with random password
        if (!user) {
            user = await User.create({
                name,
                email,
                avatar: picture,
                password: crypto.randomBytes(20).toString("hex"), // if we dont make password optional then generate a rndom but it is use less
            });
        }

        // Generate tokens
        const { accessToken, refreshToken } = generateToken(user);

        // Set refresh token cookie
        res.cookie("refreshToken", refreshToken, {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            path: "/refresh-token",
            maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
        });

        // Remove password before sending back
        const userData = user.toObject();
        delete userData.password;

        return res.status(200).json({
            message: "Google login successful",
            user: userData,
            accessToken
        });

    } catch (error) {
        console.error("Google Login Error:", error);
        return res.status(500).json({ message: "Google login failed" });
    }
};

userController.refreshToken = async (req, res) => {
    try {
        const token = req.cookies.refreshToken;
        if (!token) return res.status(401).json({ message: "No refresh token found" });

        const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
        const user = await User.findById(decoded.id);
        if (!user) return res.status(404).json({ message: "User not found" });

        const accessToken = jwt.sign(
            { id: user._id, role: user.role },
            process.env.JWT_ACCESS_SECRET,
            { expiresIn: process.env.ACCESS_TOKEN_EXPIRE }
        );

        const userData = user.toObject();
        delete userData.password;

        res.status(200).json({
            user: userData,
            accessToken
        });
    } catch (error) {
        res.status(401).json({ message: "Invalid or expired refresh token" });
    }
};

userController.updateProfile = async (req, res) => {
    const { name, avatar } = req.body
    const id = req.user.id
    try {
        const user = await User.findById(id)
        if (!user) return res.status(400).json({ message: "User does not exist" })

        const updateInfo = {}
        if (name) updateInfo.name = name;
        if (avatar) updateInfo.avatar = avatar;

        const updatedUser = await User.findByIdAndUpdate(id, updateInfo, {
            new: true,
            runValidators: true
        })
        res.status(200).json({
            message: "Profile updated successfully",
            user: {
                _id: updatedUser._id,
                name: updatedUser.name,
                email: updatedUser.email,
                avatar: updatedUser.avatar,
            },
        });

    } catch (error) {

    }
}

// Follow user (send request)
userController.sendFollowRequest = async (req, res) => {
    const { targetId } = req.body;
    const userId = req.user.id;

    try {
        // 🚫 Self follow protection
        if (userId === targetId) {
            return res.status(400).json({ message: "You cannot follow yourself" });
        }

        // 🧠 Fetch both users in parallel
        const [user, targetUser] = await Promise.all([
            User.findById(userId),
            User.findById(targetId),
        ]);

        // 🚫 Target user not found
        if (!targetUser) {
            return res.status(404).json({ message: "Target user not found" });
        }

        // 🚫 Already following
        if (targetUser.followers.includes(userId)) {
            return res.status(400).json({ message: "You are already following this user" });
        }

        // 🚫 Already following
        if (targetUser.following.includes(userId)) {
            return res.status(400).json({ message: "You have already a pending invitation from this user" });
        }

        //  Already requested
        if (targetUser.followRequests.includes(userId)) {
            return res.status(400).json({ message: "You have already sent a follow request" });
        }

        // ✅ Push follow request & add to following list
        targetUser.followRequests.push(userId);
        user.following.push(targetId);

        await Promise.all([targetUser.save(), user.save()]);

        res.status(200).json({ message: "Follow request sent successfully" });
    } catch (error) {
        res.status(500).json({
            message: "Something went wrong while sending the follow request",
            error: error.message,
        });
    }
};

// 🔹 Unfollow a user
userController.unFollow = async (req, res) => {
    const { requesterId } = req.body;
    const userId = req.user.id;

    try {
        if (userId === requesterId) {
            return res.status(400).json({ message: "You cannot unfollow yourself." });
        }

        // Find both users
        const [user, requestedUser] = await Promise.all([
            User.findById(userId),
            User.findById(requesterId)
        ]);

        if (!requestedUser) {
            return res.status(404).json({ message: "User not found." });
        }

        // Check if the current user is actually following the target user
        if (!user.following.includes(requesterId)) {
            return res.status(400).json({ message: "You are not following this user." });
        }

        // Remove from following/followers/invitation lists
        user.following = user.following.filter(id => id.toString() !== requesterId);
        user.followers = user.following.filter(id => id.toString() !== requesterId);
        requestedUser.following = requestedUser.followers.filter(id => id.toString() !== userId);
        requestedUser.followers = requestedUser.followers.filter(id => id.toString() !== userId);
        requestedUser.followRequests = requestedUser.followRequests.filter(id => id.toString() !== userId);

        await Promise.all([user.save(), requestedUser.save()]);

        res.status(200).json({ message: "You have unfollowed this user successfully." });
    } catch (error) {
        res.status(500).json({ message: "Server error while unfollowing." });
    }
};


// Accept follow request
userController.acceptFollowRequest = async (req, res) => {
    const { requesterId } = req.body;

    try {
        const user = await User.findById(req.user.id);
        if (!user) return res.status(404).json({ message: "User not found" });

        // Check if requester actually sent a request
        if (!user.followRequests.includes(requesterId))
            return res.status(400).json({ message: "No such follow request found" });

        // Remove the request from the user's pending list
        user.followRequests = user.followRequests.filter(
            (id) => id.toString() !== requesterId
        );

        // Add requester as follower (they follow you)
        if (!user.followers.includes(requesterId)) {
            user.followers.push(requesterId);
        }

        // Also, you follow the requester (mutual)
        if (!user.following.includes(requesterId)) {
            user.following.push(requesterId);
        }

        await user.save();

        // Now, update requester’s data
        const requester = await User.findById(requesterId);
        if (!requester) return res.status(404).json({ message: "Requester not found" });

        // Add you as follower to requester
        if (!requester.followers.includes(user._id)) {
            requester.followers.push(user._id);
        }

        // And make sure requester is following you
        if (!requester.following.includes(user._id)) {
            requester.following.push(user._id);
        }

        await requester.save();

        res.status(200).json({ message: "Follow request accepted — mutual follow established" });
    } catch (error) {
        res.status(500).json({
            message: "An error occurred while accepting the follow request",
            error: error.message,
        });
    }
};

// 🔹 Reject Follow Request
userController.rejectFollowRequest = async (req, res) => {
    const { requesterId } = req.body;
    const userId = req.user.id;

    try {
        // Prevent rejecting yourself
        if (userId === requesterId) {
            return res.status(400).json({ message: "You cannot reject your own request." });
        }

        // Fetch both users
        const [user, requestedUser] = await Promise.all([
            User.findById(userId),
            User.findById(requesterId),
        ]);

        // Validate users
        if (!user || !requestedUser) {
            return res.status(404).json({ message: "User not found." });
        }

        // Check if request actually exists
        if (!user.followRequests.includes(requesterId)) {
            return res.status(400).json({ message: "No follow request from this user." });
        }

        // Remove from followRequests
        user.followRequests = user.followRequests.filter(id => id.toString() !== requesterId);

        // (Optional) Clean up in targetUser if they somehow had userId in following
        requestedUser.following = requestedUser.following.filter(id => id.toString() !== userId);

        // Save both
        await Promise.all([user.save(), requestedUser.save()]);

        return res.status(200).json({ message: "Follow request rejected successfully." });
    } catch (error) {
        return res.status(500).json({ message: "Server error while rejecting follow request.", error: error.message });
    }
};


// Get following
userController.getFollowing = async (req, res) => {
    const user = await User.findById(req.user.id).populate("following", "-password");
    res.json(user.following);
};

// Get followers
userController.getFollowers = async (req, res) => {
    // const user = await User.findById(req.user.id).populate("followers", "name email avatar _id"); //only send these field
    //    When you use .select("-password"), it applies only to the root document (user), not to the populated documents (i.e., the users in followRequests).
    const user = await User.findById(req.user.id).populate("followers", "-password");
    res.json(user.followers);
};

// Get follow requests
userController.getFollowRequests = async (req, res) => {
    const user = await User.findById(req.user.id).populate("followRequests", "-password");
    res.json(user.followRequests);
};

// Get all users
userController.getAllUsers = async (req, res) => {
    const users = await User.find().populate(["followers", "following"]).select("-password");//skip only password
    res.json(users);
};

userController.getUserDetils = async (req, res) => {
    const { userId } = req.params
    try {
        const user = await User.findById(userId).select("-password")
        if (!user) res.status(400).json({ message: "User does not exist" })
        res.status(200).json(user)
    } catch (err) {
        return res.status(400).json({ message: "error while fetching user", error: error.message });
    }
}

module.exports = userController;