#!/bin/bash

# Install Playwright browsers if not already installed (for production)
# This ensures Chromium is available on Render and other production environments
if [ ! -d "node_modules/.cache/playwright" ]; then
  echo "📦 Installing Playwright browsers..."
  npx playwright install chromium
fi

# Kill any process on port 3001
lsof -ti:3001 | xargs kill -9 2>/dev/null

# Start the server
node src/server.js
