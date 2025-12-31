# AutoAI Backend - Complete Documentation

## 📋 Table of Contents
1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Project Structure](#project-structure)
4. [Core Components](#core-components)
5. [API Endpoints](#api-endpoints)
6. [Data Flow](#data-flow)
7. [Key Methods](#key-methods)
8. [Environment Variables](#environment-variables)
9. [Setup & Installation](#setup--installation)

---

## 🎯 Overview

AutoAI Backend is a Node.js/Express server that powers an autonomous AI browser agent. It provides:
- **AI Agent Execution**: Autonomous browser automation using ReAct pattern
- **Browser Control**: Playwright-based browser automation with vision capabilities
- **Task Learning**: Video-based task learning and replay
- **Authentication**: JWT-based user authentication with Supabase
- **Real-time Communication**: WebSocket support for live updates
- **Credential Management**: Secure credential storage for auto-login

---

## 🏗️ Architecture

```
┌─────────────────┐
│   Express App   │
│   (server.js)   │
└────────┬────────┘
         │
    ┌────┴────┐
    │         │
┌───▼───┐  ┌──▼──────┐
│ REST  │  │ WebSocket│
│  API  │  │  Server  │
└───┬───┘  └──┬──────┘
    │         │
┌───▼─────────▼───┐
│  Browser Agent  │
│   (agent.js)    │
└───┬─────────────┘
    │
┌───▼──────────────┐
│ Browser Controller│
│  (browser.js)    │
└──────────────────┘
```

### Core Flow:
1. **Client Request** → Express API endpoint
2. **Agent Creation** → BrowserAgent instance with callbacks
3. **Browser Launch** → Playwright browser instance
4. **AI Decision** → Gemini API for action decisions
5. **Action Execution** → Browser automation
6. **Real-time Updates** → WebSocket broadcasts
7. **Result Return** → JSON response to client

---

## 📁 Project Structure

```
backend/
├── src/
│   ├── agents/              # AI Agent implementations
│   │   ├── agent.js        # Main BrowserAgent (ReAct pattern)
│   │   ├── dom-based-agent.js
│   │   └── vision-agent.js
│   │
│   ├── config/              # Configuration files
│   │   └── supabase.js     # Supabase client setup
│   │
│   ├── controllers/         # Business logic controllers
│   │   ├── auth-controller.js    # Authentication logic
│   │   └── desktop-controller.js # Desktop automation
│   │
│   ├── database/            # Database utilities
│   │   └── task-database.js
│   │
│   ├── middleware/          # Express middleware
│   │   └── auth-middleware.js   # JWT authentication
│   │
│   ├── providers/           # Vision/AI providers
│   │   ├── vision-provider.js
│   │   ├── vision-provider-openai.js
│   │   ├── vision-provider-ollama.js
│   │   └── vision-provider-hybrid.js
│   │
│   ├── routes/              # API routes
│   │   └── auth-routes.js  # Authentication routes
│   │
│   ├── services/            # Core services
│   │   ├── browser.js           # Browser automation
│   │   ├── gemini.js            # Gemini API client
│   │   ├── session-manager.js   # Credential/session management
│   │   ├── ai-learning.js       # AI learning system
│   │   ├── research-synthesizer.js
│   │   ├── scraper.js
│   │   └── desktop-automation.js
│   │
│   ├── utils/               # Utility functions
│   │   ├── video-analyzer.js    # Video task learning
│   │   ├── task-recorder.js    # Task recording
│   │   ├── dom-inspector.js    # DOM analysis
│   │   ├── selector-helper.js
│   │   ├── visual-scanner.js
│   │   ├── vision-automation.js
│   │   ├── virtual-mouse.js
│   │   └── app-detector.js
│   │
│   └── server.js            # Main Express server
│
├── .env.example            # Environment variables template
├── package.json
├── start.sh                # Startup script
└── supabase-schema.sql     # Database schema
```

---

## 🔧 Core Components

### 1. **server.js** - Main Express Server
**Purpose**: Entry point, API routing, WebSocket server

**Key Responsibilities**:
- Express app setup and middleware
- REST API endpoints
- WebSocket server for real-time updates
- Agent session management
- File upload handling (videos)

**Key Methods**:
- `broadcast(message)` - Send message to all WebSocket clients
- Route handlers for all API endpoints

### 2. **agents/agent.js** - BrowserAgent
**Purpose**: Main AI agent implementing ReAct (Reasoning + Acting) pattern

**Key Methods**:
```javascript
constructor(updateCallback, useVision, userId)
// Creates agent with callback for updates, vision mode, and user ID

async execute(goal)
// Main execution loop - Thought → Action → Observation

async stop()
// Stop agent execution and close browser

getStatus()
// Get current agent status (status, iteration, errors, etc.)

sendUpdate(type, data)
// Send update to callback (for WebSocket broadcasting)
```

**Execution Flow**:
1. Launch browser
2. Load AI learning patterns
3. Main loop (max 50 iterations):
   - Get current page state (URL, text, DOM)
   - AI decides next action (Gemini API)
   - Execute action (browser automation)
   - Observe result
   - Check if goal achieved
4. Return final result

### 3. **services/browser.js** - BrowserController
**Purpose**: Playwright-based browser automation

**Key Methods**:
```javascript
async launch(reuseExisting)
// Launch Chromium browser (headless in production)

async executeAction(action)
// Execute browser action (goto, click, fill, scrape, etc.)

async captureScreenshot()
// Capture current page screenshot

async getCurrentUrl()
// Get current page URL

async getPageText()
// Extract text from current page

async waitForPageReady()
// Wait for page to be fully loaded

async close()
// Close browser instance
```

**Action Types Handled**:
- `goto` - Navigate to URL (with auto-login check)
- `click` - Click element
- `fill` - Fill input field
- `select` - Select dropdown option
- `scrape` - Extract structured data
- `extract` - Get page content
- `auto_login` - Auto-login with saved credentials
- `save_credentials` - Save login credentials

### 4. **services/session-manager.js** - SessionManager
**Purpose**: Credential and session management

**Key Methods**:
```javascript
async saveCredentials(domain, email, password, userId)
// Save credentials to database and local file

async getCredentials(domain, userId)
// Get saved credentials (checks DB first, then local file)

async autoLogin(page, domain, credentials)
// Automatically log in to website using saved credentials

async saveBrowserSession(page, domain, userId)
// Save browser cookies/storage for session persistence

async restoreBrowserSession(page, domain, userId)
// Restore saved browser session
```

### 5. **services/gemini.js** - GeminiClient
**Purpose**: Google Gemini API client for AI decisions

**Key Methods**:
```javascript
async decideNextAction(context)
// Get AI decision for next action (text-based)

async decideNextActionWithDOM(context)
// Get AI decision using DOM structure (faster, more accurate)

getSystemPrompt()
// Get system prompt for the agent
```

### 6. **utils/video-analyzer.js** - VideoAnalyzer
**Purpose**: Analyze video recordings to learn tasks

**Key Methods**:
```javascript
async analyzeVideo(videoPath, options)
// Analyze video frames to extract actions
// Returns learned task with action sequence
```

### 7. **utils/task-recorder.js** - TaskRecorder
**Purpose**: Save and load learned tasks

**Key Methods**:
```javascript
async saveTask(task)
// Save learned task to database

async loadTask(taskId)
// Load task from database

async listTasks()
// List all saved tasks

taskToGoal(task)
// Convert task to natural language goal
```

---

## 🌐 API Endpoints

### Authentication (`/api/auth/*`)
- `POST /api/auth/signup` - Create new user account
- `POST /api/auth/login` - Login user
- `GET /api/auth/profile` - Get user profile (requires auth)

### Agent Management (`/api/agent/*`)
- `POST /api/agent/start` - Start agent execution
  ```json
  {
    "goal": "Search for AI news",
    "useVision": false,
    "searchMode": "browser",
    "userId": "user-id",
    "sessionId": "optional-session-id"
  }
  ```
- `POST /api/agent/stop` - Stop agent execution
- `GET /api/agent/status/:sessionId` - Get agent status

### Browser (`/api/browser/*`)
- `GET /api/browser/screenshot/:sessionId` - Get browser screenshot (returns PNG)
- `GET /api/browser/view/:sessionId` - Get browser view info

### Tasks (`/api/tasks/*`)
- `GET /api/tasks` - List all learned tasks
- `GET /api/tasks/:taskId` - Get specific task
- `POST /api/tasks/:taskId/execute` - Execute learned task
- `DELETE /api/tasks/:taskId` - Delete task

### Video Learning (`/api/video/*`)
- `POST /api/video/upload` - Upload video for task learning
  ```multipart/form-data
  video: File
  description: String
  sessionId: String (optional)
  ```

### Credentials (`/api/credentials/*`)
- `POST /api/credentials/save` - Save login credentials
  ```json
  {
    "domain": "example.com",
    "email": "user@example.com",
    "password": "password",
    "userId": "user-id"
  }
  ```
- `GET /api/credentials/:userId` - Get user's saved credentials
- `DELETE /api/credentials/:id` - Delete credentials

### Search History (`/api/search-history/*`)
- `GET /api/search-history/:userId?limit=50` - Get user search history

### Health & Status
- `GET /` - Root endpoint (status check)
- `GET /api/health` - Health check with active sessions count

---

## 🔄 Data Flow

### Agent Execution Flow:
```
1. Client → POST /api/agent/start
   ↓
2. Server creates BrowserAgent instance
   ↓
3. Agent.execute(goal) called
   ↓
4. Browser launched (Playwright)
   ↓
5. Loop (max 50 iterations):
   ├─ Get page state (URL, text, DOM)
   ├─ AI decides action (Gemini API)
   ├─ Execute action (browser automation)
   ├─ Observe result
   ├─ Send update via WebSocket
   └─ Check if goal achieved
   ↓
6. Return result to client
```

### Auto-Login Flow:
```
1. Agent navigates to URL (goto action)
   ↓
2. BrowserController checks for saved credentials
   ↓
3. SessionManager.getCredentials(domain, userId)
   ├─ Check Supabase database
   └─ Fallback to local file
   ↓
4. If credentials found:
   ├─ SessionManager.autoLogin()
   ├─ Find login form fields
   ├─ Fill email and password
   ├─ Click login button
   └─ Verify success
   ↓
5. Continue with normal navigation
```

### Video Learning Flow:
```
1. Client → POST /api/video/upload
   ↓
2. Video saved to uploads/ directory
   ↓
3. VideoAnalyzer.analyzeVideo() called
   ├─ Extract frames (1 FPS)
   ├─ Analyze each frame
   ├─ Detect actions (clicks, fills, etc.)
   └─ Build action sequence
   ↓
4. TaskRecorder.saveTask() saves to database
   ↓
5. WebSocket broadcast: video_analysis_complete
```

### WebSocket Communication:
```
Client connects → WebSocket connection established
   ↓
Client can send:
- request_screenshot: Get browser screenshot
- request_browser_view: Get browser view info
   ↓
Server broadcasts:
- agent_update: Agent status updates
- browser_launched: Browser ready
- task_completed: Task finished
- video_uploaded: Video processing started
- video_analysis_complete: Video analyzed
- scrape_complete: Data extracted
- research_complete: Research finished
```

---

## 🔑 Key Methods Reference

### BrowserController Methods

| Method | Parameters | Returns | Description |
|--------|-----------|---------|-------------|
| `launch(reuseExisting)` | `boolean` | `Promise<void>` | Launch browser instance |
| `executeAction(action)` | `{type, data}` | `Promise<string>` | Execute browser action |
| `captureScreenshot()` | - | `Promise<Buffer>` | Get page screenshot |
| `getCurrentUrl()` | - | `Promise<string>` | Get current URL |
| `getPageText()` | - | `Promise<string>` | Extract page text |
| `waitForPageReady()` | - | `Promise<void>` | Wait for page load |
| `close()` | - | `Promise<void>` | Close browser |

### BrowserAgent Methods

| Method | Parameters | Returns | Description |
|--------|-----------|---------|-------------|
| `execute(goal)` | `string` | `Promise<string>` | Execute agent goal |
| `stop()` | - | `Promise<void>` | Stop execution |
| `getStatus()` | - | `Object` | Get agent status |
| `sendUpdate(type, data)` | `string, Object` | `void` | Send update |

### SessionManager Methods

| Method | Parameters | Returns | Description |
|--------|-----------|---------|-------------|
| `saveCredentials(domain, email, password, userId)` | `string, string, string, string` | `Promise<void>` | Save credentials |
| `getCredentials(domain, userId)` | `string, string` | `Promise<Object\|null>` | Get credentials |
| `autoLogin(page, domain, credentials)` | `Page, string, Object` | `Promise<boolean>` | Auto-login |
| `saveBrowserSession(page, domain, userId)` | `Page, string, string` | `Promise<void>` | Save session |
| `restoreBrowserSession(page, domain, userId)` | `Page, string, string` | `Promise<boolean>` | Restore session |

### GeminiClient Methods

| Method | Parameters | Returns | Description |
|--------|-----------|---------|-------------|
| `decideNextAction(context)` | `Object` | `Promise<Object>` | Get AI decision (text) |
| `decideNextActionWithDOM(context)` | `Object` | `Promise<Object>` | Get AI decision (DOM) |
| `getSystemPrompt()` | - | `string` | Get system prompt |

---

## 🔐 Environment Variables

See `.env.example` for complete list. Required variables:

- `SUPABASE_URL` - Supabase project URL
- `SUPABASE_ANON_KEY` - Supabase anon key
- `JWT_SECRET` - JWT signing secret
- `GEMINI_API_KEY` - Google Gemini API key

Optional:
- `PORT` - Server port (default: 3001)
- `NODE_ENV` - Environment (development/production)
- `VISION_PROVIDER` - Vision provider type
- `OPENAI_API_KEY` - OpenAI API key (if using OpenAI vision)
- `API_URL` - Base API URL for video uploads

---

## 🚀 Setup & Installation

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Setup Environment**:
   ```bash
   cp .env.example .env
   # Edit .env with your credentials
   ```

3. **Setup Supabase**:
   - Create Supabase project
   - Run `supabase-schema.sql` in SQL Editor
   - Get credentials from Settings > API

4. **Install Playwright**:
   ```bash
   npx playwright install chromium
   ```

5. **Start Server**:
   ```bash
   npm start
   # or
   npm run dev  # for development with watch mode
   ```

---

## 🌐 Production Deployment (Render, Heroku, etc.)

### Automatic Setup
The project includes automated setup scripts for production:

1. **Build Command**: `npm run build`
   - Installs Node.js dependencies
   - Creates Python virtual environment
   - Installs Python dependencies (selenium, opencv, etc.)
   - Installs Playwright browsers

2. **Start Command**: `npm start`
   - Checks and installs Python dependencies if needed
   - Starts the Node.js server

### Environment Variables (Required)
Set these in your deployment platform:

```bash
# Gemini API
GEMINI_API_KEY=your_gemini_api_key

# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key

# JWT
JWT_SECRET=your_secret_key_change_in_production

# Vision Provider (optional)
VISION_PROVIDER=gemini  # or 'openai', 'ollama', 'hybrid'
```

### Render Configuration
If deploying to Render:
- **Build Command**: `npm run build`
- **Start Command**: `npm start`
- **Environment**: Node
- Add all environment variables in Render dashboard

### Important Notes for Production
- Python 3.10+ must be available on the server
- **Now using Playwright instead of Selenium** - Comes with bundled Chromium browser
- No external Chrome installation required - Playwright includes its own browser binaries
- The build process automatically:
  1. Installs Python dependencies
  2. Installs Playwright
  3. Downloads Playwright's bundled Chromium browser
- If Python setup fails, the server will continue but Python agent features will be unavailable
- For Render, Python is pre-installed on their environment
- **Works on all platforms** including restricted environments like Render free tier

### Migration from Selenium to Playwright
The Python agent now uses Playwright instead of Selenium for better reliability and portability:
- ✅ **No Chrome installation required** - Uses bundled Chromium
- ✅ **Works in restricted environments** (Render, Heroku, etc.)
- ✅ **Better performance** and more reliable automation
- ✅ **Same API** - No changes needed to existing code

---

## 📝 Notes

- Browser runs in **headless mode** in production automatically
- Screenshots work in headless mode for live preview
- Auto-login checks credentials on every navigation
- WebSocket provides real-time updates to frontend
- All API endpoints return JSON except screenshot (returns PNG)
- Video uploads are limited to 500MB
- Agent has max 50 iterations to prevent infinite loops

---

## 🔍 Debugging

- Check console logs for agent execution flow
- WebSocket messages show real-time agent updates
- Screenshot endpoint helps debug browser state
- Agent status endpoint shows current iteration and errors

---

## 📚 Additional Resources

- See `AUTH_README.md` for authentication setup
- See `supabase-schema.sql` for database schema
- See `.env.example` for environment variables
