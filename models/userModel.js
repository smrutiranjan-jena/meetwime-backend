const mongoose = require('mongoose')
const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true,
        unique: true
    },
    password: {
        type: String,
        required: true
    },
    avatar: {
        type: String,
        default: ""
    },
    about: {
        type: String,
        default: ""
    },
    followers: [{
        type: mongoose.Schema.ObjectId,
        ref: "User"
    }],
    following: [{
        type: mongoose.Schema.ObjectId,
        ref: "User"
    }],
    followRequests: [{
        type: mongoose.Schema.ObjectId,
        ref: "User"
    }]
}, { timestamps: true })

module.exports = mongoose.model("User", userSchema)