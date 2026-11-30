import Config from "react-native-config";

const API_URL = Config.API_URL.replace(/\/+$/, "");

export default API_URL;
