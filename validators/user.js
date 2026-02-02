const Joi = require('joi');
const { validator } = require('adu-framework');
const { commonListingParameters } = validator;

const userListValidator = commonListingParameters({
  sortColumns: ['name', 'created_at']
}).concat(Joi.object({
  query: Joi.object({
    search: Joi.string().trim().allow('').label('Search Term'),
    is_active: Joi.boolean().optional().label('Is Active'),
    offset: Joi.number().integer().min(0).default(0).label('Offset'),
    limit: Joi.number().integer().min(1).max(200).default(10).label('Limit'),
    sort_column: Joi.string().default('created_at').label('Sort Column'),
    sort_order: Joi.number().integer().valid(1, -1).default(1).label('Sort Order'),
  })
}));

module.exports = {
  userListValidator
};
