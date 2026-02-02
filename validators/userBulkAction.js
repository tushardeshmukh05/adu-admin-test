const Joi = require('joi');

const bulkActionValidator = Joi.object({
    body: Joi.object({
        user_ids: Joi.array().items(Joi.number().integer().required()).min(1).required(),
        action: Joi.string().valid('activate', 'deactivate').required()
    })
});

module.exports = {
    bulkActionValidator
};
