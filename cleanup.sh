#!/bin/bash

echo "🧹 Cleaning up legacy code and documentation files..."

# Remove old JavaScript automation files
echo "Removing old JavaScript agent files..."
rm -f src/agents/agent.js
rm -f src/agents/dom-based-agent.js
rm -f src/agents/vision-agent.js
rm -f src/services/browser.js

# Remove documentation/guide MD files
echo "Removing documentation files..."
rm -f CLEANUP_GUIDE.md
rm -f PYTHON_QUICKSTART.md
rm -f PYTHON_INTEGRATION.md
rm -f AUTOLOGIN_GUIDE.md
rm -f VIDEO_LEARNING_GUIDE.md
rm -f AUTH_README.md

# Update .gitignore
echo "Updating .gitignore..."
cat >> .gitignore << 'GITIGNORE'

# Python
python-scripts/venv/
python-scripts/__pycache__/
python-scripts/**/__pycache__/
*.pyc
*.pyo
*.pyd
.Python
__pycache__/

# Credentials & Sensitive Data
python-scripts/credentials.json

# Learned Workflows & Videos
learned_workflows/
*.mp4
*.avi
*.mov

# Test Screenshots
test_*.png
test_*.jpg
GITIGNORE

echo "✅ Cleanup complete!"
echo ""
echo "Files removed:"
echo "  - src/agents/agent.js"
echo "  - src/agents/dom-based-agent.js"
echo "  - src/agents/vision-agent.js"
echo "  - src/services/browser.js"
echo "  - All guide MD files"
echo ""
echo "Next steps:"
echo "  git add -A"
echo "  git commit -m 'Migrate to Python automation, remove legacy code'"
echo "  git push"
