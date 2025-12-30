#!/bin/bash

# Quick test script for Python browser automation
# This script activates the venv and runs the test

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "🧪 Running Python Browser Automation Tests..."
echo ""

# Check if venv exists
if [ ! -d "python-scripts/venv" ]; then
    echo "❌ Virtual environment not found!"
    echo "Please run: ./setup-python.sh first"
    exit 1
fi

# Activate venv
source python-scripts/venv/bin/activate

# Run tests
python3 python-scripts/test_browser_automation.py

# Deactivate
deactivate

echo ""
echo "✅ Tests completed!"
