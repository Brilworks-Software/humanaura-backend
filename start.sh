#!/bin/bash

# Setup Python environment and install dependencies
if [ ! -d "python-scripts/venv" ] && [ ! -d ".venv" ]; then
  echo "🐍 Setting up Python environment..."
  ./setup-python.sh || {
    echo "⚠️  Python setup failed, but continuing..."
  }
fi

# Install Python dependencies if virtual environment exists
if [ -d "python-scripts/venv" ]; then
  echo "📦 Installing Python dependencies..."
  python-scripts/venv/bin/pip install -q -r python-scripts/requirements.txt 2>/dev/null || echo "⚠️  Python deps installation skipped"
elif [ -d ".venv" ]; then
  echo "📦 Installing Python dependencies..."
  .venv/bin/pip install -q -r python-scripts/requirements.txt 2>/dev/null || echo "⚠️  Python deps installation skipped"
fi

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
