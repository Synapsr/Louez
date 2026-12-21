import { Redirect } from "expo-router";

/** No other route: back to the tabs. */
const NotFound = () => <Redirect href="/" />;

export default NotFound;
