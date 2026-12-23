import { tables } from "@repo/mongoose"
import { getRedisClient } from "@repo/redis"

const rediClient = await getRedisClient();

const { LogsTable } = tables;
export type dataType = {
    teamId: string,
    organizationId: string,
    data: {
        encryptedPrompt: string,
        encryptedResponse: string,
        inputTokens: string,
        outputTokens: string,
        provider: string
        timeStamps: Date,
    },
    metaData: {
        iv: string,
        authTag: string,
        salt: string
    }
}


const createLog = async (data: dataType) => {

    try {
        const newLog = new LogsTable({
            ...data,
        })
        if (!newLog) {
            // write to error queue
            await rediClient.lPush("error", JSON.stringify({ data, error: "Unable to write logs" }))
        }
        await newLog.save()

    } catch (error) {
        console.log(error)
        // write to error queue
        await rediClient.lPush("error", JSON.stringify({ data, error: error }))
    }
}


async function getAnalyticsData() {
    const data = await rediClient.brPop("analytics", 0)
    console.log(data)
    if (data) {
        const parsedData = JSON.parse(data.element as string) as dataType
        console.log(parsedData)
        await createLog(parsedData)
    }
    await new Promise((res, _) => { setTimeout(res, 300) })
}

while (true) {
    await getAnalyticsData()
}