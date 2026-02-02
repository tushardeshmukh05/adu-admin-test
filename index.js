require("dotenv").config();
const { pgConnect } = require("adu-core");
const { app, errorHandler } = require('adu-framework');
const routes = require('./routes/index.routes.js');

const PORT = process.env.PORT || 3002;

app.use('/', routes);

app.use(errorHandler);

pgConnect()
    .then(() => {
        app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
        });
    })
    .catch(err => {
        console.error('Database connection error:', err);
    });


    process.on('uncaughtException', err => console.error('uncaughtException:', err));
process.on('unhandledRejection', err => console.error('unhandledRejection:', err));
