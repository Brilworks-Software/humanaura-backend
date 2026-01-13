# Parameterized Recording Feature 🎯

## Overview

Record browser workflows **once** and replay them with **different parameters** - no need to re-record!

Perfect for:
- Sending messages to multiple people (Instagram DMs, emails)
- Searching for different products/names
- Filling forms with different data
- Any repetitive task with variable inputs

## How It Works

### 1. **Record Once** 🔴
Record your workflow with sample data:
```javascript
// Example: Search for "Virat Kohli" on Instagram and send DM
1. Open Instagram
2. Search for "Virat Kohli"
3. Click profile
4. Click Message
5. Type "Hello"
```

### 2. **AI Detects Parameters** 🤖
Gemini AI automatically identifies which values should be parameters:
- ✅ Search terms → `{{SEARCH_NAME}}`
- ✅ Message text → `{{MESSAGE_TEXT}}`
- ✅ Email addresses → `{{EMAIL}}`
- ❌ URLs, IDs (not parameterized)

### 3. **Replay with Different Data** ▶️
Use the same recording with new values:
```javascript
// Replay with "Rohit Sharma"
params: { SEARCH_NAME: "Rohit Sharma", MESSAGE_TEXT: "Hi!" }

// Replay with "MS Dhoni"
params: { SEARCH_NAME: "MS Dhoni", MESSAGE_TEXT: "Hello Captain!" }
```

## API Usage

### Start Recording
```bash
POST /api/recorder/start
Content-Type: application/json

{
  "name": "instagram-dm",
  "startUrl": "https://www.instagram.com"
}
```

### Stop Recording (AI Analyzes)
```bash
POST /api/recorder/stop
```

Response includes AI-detected parameters:
```json
{
  "success": true,
  "recording": {
    "fileName": "instagram-dm_2026-01-12.js",
    "actionsCount": 8
  }
}
```

### Replay with Custom Parameters
```bash
POST /api/recorder/replay
Content-Type: application/json

{
  "fileName": "instagram-dm_2026-01-12.js",
  "params": {
    "SEARCH_NAME": "Rohit Sharma",
    "MESSAGE_TEXT": "Hello from bot!"
  }
}
```

## Frontend Example

```javascript
// 1. Record workflow
async function recordWorkflow() {
  await fetch('http://localhost:3001/api/recorder/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'send-dm',
      startUrl: 'https://instagram.com'
    })
  });
  
  // User performs actions in opened browser
  // Then stop recording:
  
  const result = await fetch('http://localhost:3001/api/recorder/stop', {
    method: 'POST'
  });
  
  return await result.json();
}

// 2. Replay with different users
async function sendDMToMultipleUsers(fileName, users) {
  for (const user of users) {
    await fetch('http://localhost:3001/api/recorder/replay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: fileName,
        params: {
          SEARCH_NAME: user.name,
          MESSAGE_TEXT: user.customMessage
        }
      })
    });
    
    // Wait between replays
    await new Promise(r => setTimeout(r, 5000));
  }
}

// Usage
const recording = await recordWorkflow();
await sendDMToMultipleUsers(recording.recording.fileName, [
  { name: 'Rohit Sharma', customMessage: 'Hi Rohit!' },
  { name: 'MS Dhoni', customMessage: 'Hello Captain!' },
  { name: 'Virat Kohli', customMessage: 'Hey Virat!' }
]);
```

## Command Line Usage

Generated recordings can also be run from command line:

```bash
# Replay with default parameters
node recordings/instagram-dm_2026-01-12.js

# Replay with custom parameters
node recordings/instagram-dm_2026-01-12.js --params '{"SEARCH_NAME":"Rohit Sharma","MESSAGE_TEXT":"Hi!"}'
```

## Generated Script Format

```javascript
// Recording: instagram-dm
// Parameters (can be customized on replay):
//   {{SEARCH_NAME}}: Name to search for (default: "Virat Kohli")
//   {{MESSAGE_TEXT}}: Message content (default: "Hello")

import { chromium } from 'playwright';

const DEFAULT_PARAMS = {
  "SEARCH_NAME": "Virat Kohli",
  "MESSAGE_TEXT": "Hello"
};

async function replay(customParams = {}) {
  const params = { ...DEFAULT_PARAMS, ...customParams };
  
  console.log('📝 Parameters:', params);
  
  const context = await chromium.launchPersistentContext(...);
  const page = context.pages()[0];
  
  await page.goto('https://instagram.com');
  
  // Fill: input[placeholder="Search"] (parameterized as {{SEARCH_NAME}})
  await page.locator('input[placeholder="Search"]').fill(`${params.SEARCH_NAME}`);
  
  // Click: button[text="Message"]
  await page.locator('button').filter({ hasText: 'Message' }).click();
  
  // Fill: textarea[placeholder="Message..."] (parameterized as {{MESSAGE_TEXT}})
  await page.locator('textarea[placeholder="Message..."]').fill(`${params.MESSAGE_TEXT}`);
}

// Parse --params argument
const args = process.argv.slice(2);
const paramsIndex = args.indexOf('--params');
let customParams = {};
if (paramsIndex !== -1) {
  customParams = JSON.parse(args[paramsIndex + 1]);
}

replay(customParams);
```

## Use Cases

### 1. Social Media Automation
Record: DM to one person  
Replay: DM to 100 people with personalized messages

### 2. E-commerce
Record: Search for "laptop"  
Replay: Search for different products automatically

### 3. Form Filling
Record: Fill form with test data  
Replay: Fill with real customer data

### 4. Testing
Record: Login as "test@user.com"  
Replay: Test with different user accounts

## Demo

Run the interactive demo:
```bash
node test-parameterized-recording.js
```

This will guide you through:
1. Recording a workflow
2. AI parameter detection
3. Replaying with different parameters

## Benefits

✅ **Record Once, Use Forever** - No need to re-record for each variation  
✅ **AI-Powered** - Automatically detects what should be parameterized  
✅ **Type-Safe** - Generated scripts include parameter validation  
✅ **Flexible** - Works with any website or workflow  
✅ **Scalable** - Batch replay for hundreds of variations  

## Notes

- AI requires `GEMINI_API_KEY` environment variable
- Parameters detected based on context and repetition patterns
- Generated scripts are standalone and portable
- Browser uses same Chrome profile as recording for consistency
