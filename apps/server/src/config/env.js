const path = require("node:path");
const { loadProfile } = require("./profile");

if (process.env.NODE_ENV !== "production") {
  require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
}
module.exports = loadProfile(process.env);
