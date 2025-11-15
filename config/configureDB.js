const mongoose = require('mongoose')
const configureDB = async () => {
    try {
        await mongoose.connect('mongodb://127.0.0.1:27017/meetwime', {
            useNewUrlParser: true,
            useUnifiedTopology: true,
        })
        console.log('Connected to db')
    } catch (err) {
        console.log('Failed to connect db', err.message)
    }
}

module.exports = configureDB;
