import mongoose from "mongoose";
import dotenv from "dotenv"
dotenv.config()
const CONNECTION_URL = process.env.MONGO_URL as string;
mongoose.connect(CONNECTION_URL!).then(() => console.log('Connected!'));

const schema = mongoose.Schema
const ObjectId = schema.ObjectId;

const logs = new schema({
    id: ObjectId,
    teamId: {
        type: String,
        required: true
    },
    organizationId: {
        type: String,
        required: true
    },
    data: {
        encryptedResponse: String,
        encryptedPrompt: String,
        timeStamps: {
            type: Date,
            required: true
        },
        inputTokens: {
            type: String,
            required: true
        },
        outputTokens: {
            type: String,
            required: true
        },
        provider: {
            type: String
        }
    },
    metaData: {
        iv: String,
        salt: String,
        authTag: String,
    }
})

const LogsTable = mongoose.model("logs_table", logs)

export { LogsTable }

