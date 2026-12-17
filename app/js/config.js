// Tunvy web app settings. These values are public by design (they ship inside every app too);
// what protects your data is Firebase's security rules and the website-only restrictions on the keys.
export const FIREBASE = {
  apiKey: "AIzaSyBi3oOXQILqwPjkqtJxDWVBy0GEZscCkk0",
  projectId: "musify-ba8e8",
};
// Google sign-in (the same web client the Android app uses). Your site's address must be added to
// this client's "Authorized JavaScript origins" in Google Cloud for the button to work.
export const GOOGLE_CLIENT_ID = "22834535966-mt5qr8l1daojh4bltu6lslh6o11at91c.apps.googleusercontent.com";
// YouTube Data API v3 key for search. Restrict it to your site's address in Google Cloud.
// Leave empty and the app still plays your library; search shows how to switch it on.
export const YOUTUBE_API_KEY = "AIzaSyCNkME17J0k4OIQu2SVwGldmnzztO3JjeI";
export const REGION = "LK";
export const VERSION = "1.0.0";
