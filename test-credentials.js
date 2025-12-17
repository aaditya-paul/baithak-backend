// Test LiveKit credentials
const { AccessToken } = require("livekit-server-sdk");
require("dotenv").config();

const LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY;
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET;

console.log("Testing LiveKit credentials...\n");
console.log(
  "API Key:",
  LIVEKIT_API_KEY ? `${LIVEKIT_API_KEY.substring(0, 10)}...` : "NOT SET"
);
console.log(
  "API Secret:",
  LIVEKIT_API_SECRET ? `${LIVEKIT_API_SECRET.substring(0, 10)}...` : "NOT SET"
);
console.log("");

if (!LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
  console.error("❌ ERROR: LiveKit credentials not set in .env file");
  console.log("\nPlease check your .env file and ensure you have:");
  console.log("LIVEKIT_API_KEY=your_api_key_here");
  console.log("LIVEKIT_API_SECRET=your_api_secret_here");
  console.log("\nTo get credentials:");
  console.log("1. Go to https://cloud.livekit.io/");
  console.log("2. Sign in or create an account");
  console.log("3. Create a new project");
  console.log("4. Copy your API Key and API Secret");
  process.exit(1);
}

async function testCredentials() {
  try {
    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity: "test-user",
      name: "Test User",
    });

    at.addGrant({
      roomJoin: true,
      room: "test-room",
      canPublish: true,
      canSubscribe: true,
    });

    const token = await at.toJwt();
    console.log("✅ Token generation successful!");
    console.log("\nYour LiveKit credentials are valid.");
    console.log("\nGenerated test token (first 50 chars):");
    console.log(String(token).substring(0, 50) + "...");
    console.log("\n🎉 You can now start your application!");
  } catch (error) {
    console.error("❌ ERROR generating token:", error.message);
    console.log("\nYour credentials appear to be invalid.");
    console.log("Please verify:");
    console.log('1. API Key starts with "API" and is the correct length');
    console.log("2. API Secret is correctly copied from LiveKit Cloud");
    console.log("3. No extra spaces or quotes in the .env file");
    process.exit(1);
  }
}

testCredentials();
