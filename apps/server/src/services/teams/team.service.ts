import prisma from "@repo/db";


export const createNewTeam = async (organizationId: string, teamName: string) => {
    try {
        const newTeam = await prisma.$transaction(async (tx) => {
            const team = await tx.teams.create({
                data: {
                    organizationId: organizationId,
                    teamName: teamName,
                    verified: false
                }
            })
            return team;
        }, { maxWait: 5000, timeout: 10000 })
        if (!newTeam) return { team: null, message: "Unable to create team" }
        return { team: newTeam }
    } catch (error: any) {
        console.log(error)
        return {
            team: null,
            message: error.message || "Something went wrong"
        }
    }
}