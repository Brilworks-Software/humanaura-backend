#!/bin/bash
# Build script for production deployment (Render, etc.)

set -e  # Exit on error

echo "🔨 Starting build process..."

# Install Node.js dependencies
echo "📦 Installing Node.js dependencies..."
npm install

# Install Playwright browsers (bundled Chromium)
echo "🌐 Installing Playwright browsers..."
# Install chromium browser - this is required for the app to work
# On Render and other cloud platforms, we need bundled Chromium
if npx playwright install chromium; then
  echo "✅ Playwright Chromium installed successfully"
else
  echo "❌ Failed to install Playwright Chromium"
  echo "⚠️  This is a critical error - the app may not work without browsers"
  echo "⚠️  Trying alternative installation method..."
  # Try installing with explicit path
  PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium || {
    echo "❌ All installation methods failed"
    exit 1  # Fail the build if browsers can't be installed
  }
fi

echo "✅ Build complete!"
