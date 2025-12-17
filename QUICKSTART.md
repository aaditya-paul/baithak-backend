# Quick Start Guide for Baithak

## Option 1: Using LiveKit Cloud (Easiest)

1. Go to https://cloud.livekit.io/ and sign up
2. Create a new project
3. Copy your credentials to backend/.env:
   ```
   LIVEKIT_API_KEY=your_actual_key
   LIVEKIT_API_SECRET=your_actual_secret
   ```
4. Copy the WebSocket URL to frontend/.env.local:
   ```
   NEXT_PUBLIC_LIVEKIT_URL=wss://your-project.livekit.cloud
   ```

## Option 2: Local Development with Docker

If you have Docker installed:

```bash
docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server --dev
```

Use these default credentials:
```
# backend/.env
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret

# frontend/.env.local
NEXT_PUBLIC_LIVEKIT_URL=ws://localhost:7880
```

## Starting the Application

### Terminal 1 - Start Backend
```bash
cd backend
node index.js
```

### Terminal 2 - Start Frontend  
```bash
cd frontend
npm run dev
```

### Terminal 3 - Start LiveKit (if using local)
```bash
docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server --dev
```

## Testing

1. Open http://localhost:3000
2. Enter your name
3. Allow camera/microphone
4. Create or join a room
5. Open in another browser/tab to test multi-user

## Tips

- Use Chrome or Edge for best compatibility
- Test with at least 2 participants to see all features
- Try different view modes (Grid, Speaker, Sidebar)
- Use the pin feature in Speaker/Sidebar views
- Test chat and reactions

## Troubleshooting

**Port already in use?**
- Backend: Change PORT in backend/.env
- Frontend: Use `npm run dev -- -p 3001`
- LiveKit: Change port mapping in Docker command

**Connection issues?**
- Check firewall settings
- Ensure WebSocket URL is correct
- Verify LiveKit server is running
- Check browser console for errors
