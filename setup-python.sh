#!/bin/bash

# Setup Python environment for Humanaura Agent
# This script creates a virtual environment and installs dependencies

set -e  # Exit on error

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PYTHON_DIR="$SCRIPT_DIR/python-scripts"
VENV_DIR="$PYTHON_DIR/venv"

echo "🐍 Setting up Python environment for Humanaura Agent..."

# Check if Python 3 is installed
if ! command -v python3 &> /dev/null; then
    echo "❌ Python 3 is not installed. Please install Python 3.10 or higher."
    exit 1
fi

# Check Python version
PYTHON_VERSION=$(python3 --version | cut -d' ' -f2)
echo "✓ Found Python $PYTHON_VERSION"

# Check if venv module is available
if ! python3 -m venv --help &> /dev/null; then
    echo "❌ python3-venv is not installed."
    echo ""
    echo "Please install it with:"
    echo "  sudo apt install python3-venv"
    echo ""
    echo "Or on other systems:"
    echo "  - Fedora/RHEL: sudo dnf install python3-virtualenv"
    echo "  - macOS: venv should be included with Python"
    echo ""
    exit 1
fi

# Create virtual environment if it doesn't exist
if [ ! -d "$VENV_DIR" ]; then
    echo "📦 Creating virtual environment..."
    python3 -m venv "$VENV_DIR"
    echo "✓ Virtual environment created at $VENV_DIR"
else
    echo "✓ Virtual environment already exists"
fi

# Activate virtual environment
echo "🔧 Activating virtual environment..."
source "$VENV_DIR/bin/activate"

# Upgrade pip
echo "📦 Upgrading pip..."
pip install --upgrade pip > /dev/null

# Install dependencies
echo "📦 Installing Python dependencies..."
if [ -f "$PYTHON_DIR/requirements.txt" ]; then
    pip install -r "$PYTHON_DIR/requirements.txt"
    echo "✓ Dependencies installed"
else
    echo "⚠️  requirements.txt not found, skipping dependency installation"
fi

# Run health check
echo "🏥 Running health check..."
HEALTH_CHECK=$(python3 "$PYTHON_DIR/_health_check.py" '{}' 2>&1)
if echo "$HEALTH_CHECK" | grep -q '"success": true'; then
    echo "✓ Health check passed"
    echo "$HEALTH_CHECK" | python3 -m json.tool 2>/dev/null || echo "$HEALTH_CHECK"
else
    echo "❌ Health check failed:"
    echo "$HEALTH_CHECK"
    exit 1
fi

echo ""
echo "✅ Python environment setup complete!"
echo ""
echo "To activate the virtual environment manually, run:"
echo "  source $VENV_DIR/bin/activate"
echo ""
echo "To deactivate, run:"
echo "  deactivate"
