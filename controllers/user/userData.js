const { PgQuery } = require('adu-core');
const { APIError } = require('adu-framework');
const httpStatus = require('http-status');


module.exports = {
  validate: require('../../validators/user').userListValidator,
  handler: async (req, user) => {
    try {
      const { search = '', is_active = null, offset, limit, sort_column, sort_order } = req.query;
      const sortOrderSql = sort_order === 1 ? 'ASC' : 'DESC';

      let baseQuery = `FROM adu_users u WHERE 1=1`;

      if (search) {
        baseQuery += ` AND (u.user_name ILIKE '%${search}%' OR u.email ILIKE '%${search}%' OR CONCAT(u.first_name, ' ', u.last_name) ILIKE '%${search}%')`;
      }

      if (is_active !== null) {
        baseQuery += ` AND u.is_active = ${is_active}`;
      }

      const dataQuery = `
        SELECT 
          u.id,
          u.email,
          CONCAT(u.first_name, ' ', u.last_name) AS name,
          u.is_active,
          u.created_at
        ${baseQuery}
        ORDER BY ${sort_column === 'name' ? "CONCAT(u.first_name, ' ', u.last_name)" : sort_column} ${sortOrderSql}
        LIMIT ${limit} OFFSET ${offset}
      `;
      const users = await PgQuery.query(dataQuery);

      const countQuery = `SELECT COUNT(*) AS total ${baseQuery}`;
      const countResult = await PgQuery.query(countQuery);
      const total = countResult[0].total;

      return {
        status: true,
        message: 'Users retrieved successfully',
        data: {
          items: users.map(u => ({
            id: u.id,
            email: u.email,
            name: u.name,
            is_active: u.is_active,
            created_at: u.created_at
          })),
          records: total
        }
      };
    } catch (err) {
      throw new APIError(httpStatus.INTERNAL_SERVER_ERROR, 'Error fetching users', true, err.stack, err);
    }
  }
};
