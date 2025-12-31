#!/bin/bash
# Setup Chrome/Chromium for production environments

echo "🌐 Setting up Chrome for Selenium..."

# Check if Chrome/Chromium is already installed
if command -v google-chrome &> /dev/null || command -v chromium &> /dev/null || command -v chromium-browser &> /dev/null; then
    echo "✅ Chrome/Chromium already installed"
    exit 0
fi

# Try to use Playwright's Chromium for Selenium
PLAYWRIGHT_CHROMIUM="$HOME/.cache/ms-playwright/chromium-*/chrome-linux/chrome"
if [ -f $PLAYWRIGHT_CHROMIUM ]; then
    echo "✅ Found Playwright Chromium, will use it"
    # Create symlink in a location Python can find
    mkdir -p "$HOME/.local/bin"
    ln -sf $PLAYWRIGHT_CHROMIUM "$HOME/.local/bin/google-chrome"
    export PATH="$HOME/.local/bin:$PATH"
    echo "✅ Chromium setup complete"
    exit 0
fi

# If running with root access (Docker, etc.), install Chrome
if [ "$EUID" -eq 0 ] && command -v apt-get &> /dev/null; then
    echo "Installing Chrome with apt-get..."
    apt-get update
    apt-get install -y wget gnupg2
    wget -q -O - https://dl-ssl.google.com/linux/linux_signing_key.pub | apt-key add -
    echo "deb [arch=amd64] http://dl.google.com/linux/chrome/deb/ stable main" >> /etc/apt/sources.list.d/google-chrome.list
    apt-get update
    apt-get install -y google-chrome-stable || apt-get install -y chromium-browser
    echo "✅ Chrome installed"
else
    echo "⚠️  Cannot install Chrome (no root access or apt-get unavailable)"
    echo "⚠️  Selenium will try to use system Chrome if available"
fi
