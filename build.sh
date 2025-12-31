#!/bin/bash
# Build script for production deployment (Render, etc.)

set -e  # Exit on error

echo "🔨 Starting build process..."

# Install Node.js dependencies
echo "📦 Installing Node.js dependencies..."
npm install

# Setup Python environment
echo "🐍 Setting up Python environment..."
if command -v python3 &> /dev/null; then
    # Create virtual environment in python-scripts/venv
    if [ ! -d "python-scripts/venv" ]; then
        echo "Creating Python virtual environment..."
        python3 -m venv python-scripts/venv
    fi
    
    # Activate and install Python dependencies
    echo "📦 Installing Python dependencies..."
    source python-scripts/venv/bin/activate
    pip install --upgrade pip
    pip install -r python-scripts/requirements.txt
    
    # Install Playwright browsers (bundled Chromium)
    echo "🌐 Installing Playwright browsers..."
    playwright install chromium || echo "⚠️  Playwright browser installation had issues"
    
    deactivate
    
    echo "✅ Python environment setup complete"
else
    echo "⚠️  Python3 not found, skipping Python setup"
fi

echo "✅ Build complete!"
