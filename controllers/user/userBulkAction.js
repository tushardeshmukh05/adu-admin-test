const { PgQuery } = require('adu-core');
const { APIError } = require('adu-framework');
const httpStatus = require('http-status');

module.exports = {
    validate: require('../../validators/userBulkAction').bulkActionValidator,

    handler: async (req) => {
        try {
            const { action, user_ids } = req.body;

            const newStatus = action === 'activate';

            const usersToUpdate = await PgQuery.query(
                `
                SELECT id, is_active
                FROM adu_users
                WHERE id = ANY($1::int[])
                AND is_active = $2
                `,
                [user_ids, !newStatus]
            );

            if (!usersToUpdate.length) {
                return {
                    status: false,
                    message: `No users eligible to ${action}`,
                    data: []
                };
            }

            const idsToUpdate = usersToUpdate.map(u => u.id);

            const updatedUsers = await PgQuery.query(
                `
                UPDATE adu_users
                SET is_active = $1
                WHERE id = ANY($2::int[])
                RETURNING id, email, is_active
                `,
                [newStatus, idsToUpdate]
            );

            return {
                status: true,
                message: `Users ${action}d successfully`,
                data: updatedUsers
            };

        } catch (err) {
            throw new APIError(httpStatus.INTERNAL_SERVER_ERROR, 'Error performing bulk action', true, err.stack, err);
        }
    }
};
