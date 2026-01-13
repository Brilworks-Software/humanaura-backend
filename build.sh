#!/bin/bash
# Build script for production deployment (Render, etc.)

set -e  # Exit on error

echo "🔨 Starting build process..."

# Install Node.js dependencies
echo "📦 Installing Node.js dependencies..."
npm install

# Install Playwright browsers (bundled Chromium)
echo "🌐 Installing Playwright browsers..."
npx playwright install chromium || echo "⚠️  Playwright browser installation had issues"

echo "✅ Build complete!"
