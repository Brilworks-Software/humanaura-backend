#!/bin/bash
# Build script for production deployment (Render, etc.)

# Don't exit on error immediately - we want to try multiple installation methods
set +e

echo "🔨 Starting build process..."

# Ensure node_modules/.bin is in PATH
export PATH="$PWD/node_modules/.bin:$PATH"

# Install Node.js dependencies
echo "📦 Installing Node.js dependencies..."
npm install

# Check if npm install succeeded
if [ $? -ne 0 ]; then
  echo "❌ npm install failed"
  exit 1
fi

# Install Playwright browsers (bundled Chromium)
echo "🌐 Installing Playwright browsers..."
# Install chromium browser - this is required for the app to work
# On Render and other cloud platforms, we need bundled Chromium

PLAYWRIGHT_INSTALLED=0

# Method 1: Try using node to run playwright CLI directly (most reliable - doesn't depend on PATH)
if [ -f "./node_modules/playwright/cli.js" ]; then
  echo "📦 Method 1: Using node to run Playwright CLI directly..."
  node ./node_modules/playwright/cli.js install chromium
  if [ $? -eq 0 ]; then
    PLAYWRIGHT_INSTALLED=1
    echo "✅ Playwright Chromium installed successfully (method 1)"
  fi
fi

# Method 2: Try using local binary directly (if PATH is set correctly)
if [ $PLAYWRIGHT_INSTALLED -eq 0 ] && [ -f "./node_modules/.bin/playwright" ]; then
  echo "📦 Method 2: Using local Playwright binary..."
  ./node_modules/.bin/playwright install chromium
  if [ $? -eq 0 ]; then
    PLAYWRIGHT_INSTALLED=1
    echo "✅ Playwright Chromium installed successfully (method 2)"
  fi
fi

# Method 3: Try npm exec (should work if npm is available)
if [ $PLAYWRIGHT_INSTALLED -eq 0 ]; then
  echo "📦 Method 3: Using npm exec..."
  npm exec --yes -- playwright install chromium 2>/dev/null
  if [ $? -eq 0 ]; then
    PLAYWRIGHT_INSTALLED=1
    echo "✅ Playwright Chromium installed successfully (method 3)"
  fi
fi

# Method 4: Try npx (if available)
if [ $PLAYWRIGHT_INSTALLED -eq 0 ] && command -v npx &> /dev/null; then
  echo "📦 Method 4: Using npx..."
  npx --yes playwright install chromium 2>/dev/null
  if [ $? -eq 0 ]; then
    PLAYWRIGHT_INSTALLED=1
    echo "✅ Playwright Chromium installed successfully (method 4)"
  fi
fi

# Check if installation succeeded
if [ $PLAYWRIGHT_INSTALLED -eq 0 ]; then
  echo "❌ All installation methods failed"
  echo "⚠️  Warning: The app may not work without Playwright browsers"
  echo "⚠️  Continuing build anyway..."
else
  echo "✅ Playwright Chromium installation completed"
fi

echo "✅ Build complete!"
